// Render the actual signed APK assets. Mock only Android's WebView bridge and media responses.
import assert from 'node:assert/strict'
import { readFileSync, mkdirSync } from 'node:fs'
import { unzipSync } from 'fflate'
import { chromium, expect } from '@playwright/test'
const version = JSON.parse(readFileSync('package.json')).version
const apk = unzipSync(readFileSync(process.env.NAGI_TEST_APK || 'release/Nagi-Android-' + version + '.apk'))
if (process.env.NAGI_UI_SOURCE === '1') {
  const { buildSync } = await import('esbuild')
  apk['assets/app.js'] = buildSync({
    entryPoints: ['android/app.js'],
    bundle: true,
    loader: { '.txt': 'text' },
    platform: 'browser',
    target: 'chrome87',
    write: false,
  }).outputFiles[0].contents
  apk['assets/app.css'] = readFileSync('android/assets/app.css')
}
const collection = {
  format: 'nagi/1',
  cards: [
    {
      id: 'c1',
      term: '星',
      reading: 'ほし',
      definition: 'estrela',
      deck: 'Nagi · Vocabulário::N5',
      due: 0,
      kind: 'term',
    },
  ],
  examples: [{ id: 'e1', card: 'c1', sentence: '星が見える。', target: '星', offset16: 0, work: 'w1' }],
  works: [
    {
      id: 'w1',
      title: '海の音 第1巻',
      kind: 'Novel',
      path: 'media/0.txt',
      position: 0,
      changed: 0,
      status: 'Em andamento',
    },
  ],
}
const browser = await chromium.launch({ channel: process.env.NAGI_TEST_CHROMIUM ? undefined : 'msedge', headless: true })
mkdirSync('.test-output', { recursive: true })
try {
  for (const [width, height] of [
    [320, 690],
    [390, 844],
    [1024, 768],
    [1180, 820],
  ]) {
    const p = await browser.newPage({ viewport: { width, height }, isMobile: true, hasTouch: true })
    const errors = []
    let connectedCollection = false
    let testReinforce = false, longSample = false
    p.on('pageerror', (e) => errors.push(e.message))
    await p.route('https://nagi.invalid/**', (r) => {
      const key = new URL(r.request().url()).pathname.slice(1)
      if (key==='media/reading.srt')return r.fulfill({contentType:'text/plain;charset=utf-8',
        body:'1\n00:00:00,500 --> 00:00:01,000\n星が\n\n2\n00:00:01,010 --> 00:00:01,450\n見える！'})
      if (key==='media/silence.wav') {
        const wav=Buffer.alloc(32044)
        wav.write('RIFF'); wav.writeUInt32LE(32036,4); wav.write('WAVEfmt ',8)
        wav.writeUInt32LE(16,16); wav.writeUInt16LE(1,20); wav.writeUInt16LE(1,22)
        wav.writeUInt32LE(8000,24); wav.writeUInt32LE(16000,28); wav.writeUInt16LE(2,32)
        wav.writeUInt16LE(16,34); wav.write('data',36); wav.writeUInt32LE(32000,40)
        return r.fulfill({contentType:'audio/wav',body:wav})
      }
      if(key==='media/first.srt'||key==='media/second.srt'){
        const body=[0,1,2].map(n=>(n+1)+'\n00:00:0'+(2+n*2)+',000 --> 00:00:0'+(3+n*2)+',000\n日本語'+n).join('\n\n')
        return r.fulfill({contentType:'text/plain',body})
      }
      if(key==='catalog-search')return r.fulfill({json:[
        {title:'星空',key:'anilist:1',year:2025,cover:'https://s4.anilist.co/cover.jpg',provider:'AniList',kind:'Anime'},
        {title:'星空の夜',key:'anilist:2',mal:42,year:2026,provider:'AniList',kind:'Anime'}
      ]})
      if (key==='catalog-cover'||key.startsWith('page/'))
        return r.fulfill({ contentType: 'image/png', body: Buffer.from(apk['assets/logo.png']) })
      const body =
        key === 'nagi.json'
          ? JSON.stringify(connectedCollection ? collection : {})
          : key === 'media/0.txt'
            ? (testReinforce?'星が見えた。\n新しい星。':'青い海です。\n次の行。\n🌊海が見える。\nうみは広い。'+(longSample?'\n猫と空と海。'.repeat(12):''))
            : apk['assets/' + key]
      if (!body) return r.abort()
      const type = {
        js: 'text/javascript',
        html: 'text/html',
        json: 'application/json',
        png: 'image/png',
        svg: 'image/svg+xml',
        woff2: 'font/woff2',
        css: 'text/css',
        txt: 'text/plain',
      }[key.split('.').pop()]
      return r.fulfill({
        contentType: type + ';charset=utf-8',
        body: typeof body === 'string' ? body : Buffer.from(body),
      })
    })
    await p.addInitScript(() => {
      window.Nagi = {
        journal: () => localStorage.getItem('journal') || '{}',
        store: (s) => {
          localStorage.setItem('journal', s)
          return true
        },
        speak: text => { window.spoken = text },
        hasDictionary: () => true,
        pages: () => 4,
        selectFile: (kind, work) => (window.picked = { kind, work }),
        dictionaries: () => JSON.stringify([{ title: 'Teste', count: 1 }]),
        search: (q) =>
          JSON.stringify(
            q.startsWith('将来の夢') ? ['将来の夢','将来','将'].map(term=>({term,target:term,source:'Teste',reading:'しょう',definition:term+'の説明'})) :
            q.startsWith('海')
              ? [{ term: '海', reading: 'うみ', definition: 'mar', source: 'Teste', target: '海' }]
              : [],
          ),
        connect: (code, delta) => {
          window.sent = { code, delta: JSON.parse(delta) }
        },
      }
    })
    const shot = async (name) => {
      assert.ok(
        await p.evaluate(() => document.documentElement.scrollWidth <= innerWidth),
        name + ' horizontal overflow',
      )
      await p.screenshot({ path: '.test-output/android-' + name + '-' + width + '.png' })
    }
    const click = (a, root = '#app') =>
      p
        .locator(root + ' [data-action="' + a + '"]')
        .first()
        .tap({ timeout: 8500 })
    await p.goto('https://nagi.invalid/index.html')
    await expect(p.locator('#app')).toContainText('Estude japonês')
    await shot('start')
    await click('dict')
    await p.getByRole('button',{name:'Excluir Teste'}).tap()
    await expect(p.locator('#confirm-delete')).toHaveCount(1)
    await click('close','#popup')
    await expect(p.locator('[data-dict]')).toHaveCount(1)
    await p.fill('#q', '朝')
    await click('find')
    await expect(p.locator('#entries')).toContainText('manhã')
    await p.fill('#q','将来の夢は')
    await click('find')
    await p.getByRole('button',{name:'将来',exact:true}).tap()
    await expect(p.locator('#entries')).toContainText('将来の説明')
    await p.locator('#settings').tap()
    await click('providers')
    await expect(p.locator('#tmdb-token')).toHaveAttribute('type','password')
    await click('close','#popup')
    await click('pref')
    await p.locator('#pref-theme').selectOption('Escuro')
    await click('save-options', '#popup')
    await expect(p.locator('html')).toHaveAttribute('data-theme', 'Escuro')
    await p.locator('#theme').tap()
    await click('library', '#nav')
    await expect(p.locator('.work')).toHaveCount(0)
    await click('review', '#nav')
    await expect(p.locator('.deck')).toHaveCount(0)
    connectedCollection = true
    collection.examples[0].voice='media/silence.wav'
    collection.reviews=[{id:'missed',card:'c1',stamp:Date.now()-60000,grade:1}]
    await p.reload()
    await click('review', '#nav')
    await click('listening-practice')
    await p.getByRole('button',{name:'Só erros'}).tap()
    await expect(p.locator('#ear-clip')).toContainText('Frase 1 de 1')
    await expect(p.locator('#ear-answer')).toBeHidden()
    await p.getByRole('button',{name:'Ouvir frase'}).tap()
    await p.getByRole('button',{name:'Pausar frase'}).tap({timeout:3500})
    await p.locator('#ear-reveal').tap()
    await expect(p.locator('#ear-answer mark')).toHaveText('星')
    await shot('listening')
    await p.getByRole('button',{name:'Ditado',exact:true}).tap()
    await expect(p.locator('.ear-options button').last()).toBeHidden()
    await p.getByLabel('Escreva o que ouviu').fill('星見える')
    await p.locator('#ear-check').tap()
    await expect(p.locator('#ear-correction')).toContainText('1 diferença')
    await expect(p.locator('#ear-correction mark').last()).toHaveText('が')
    await shot('dictation')
    await p.getByLabel('Escreva o que ouviu').fill('ホシが見える')
    await p.locator('#ear-check').tap()
    await expect(p.locator('#ear-correction')).toContainText('Escrita correta')
    await p.locator('#ear-reveal').tap()
    await p.locator('#ear-reveal').tap()
    await expect(p.locator('#ear-text')).toHaveValue('ホシが見える')
    await p.getByRole('button',{name:'Ouvir e repetir',exact:true}).tap()
    await p.getByRole('button',{name:'Ouvir frase'}).tap()
    await p.getByRole('button',{name:'Interromper pausa'}).tap({timeout:6000})
    await expect(p.locator('#ear-rest')).toBeHidden()
    await click('close','#popup')
    {
      const before=await p.evaluate(()=>Nagi.journal())
      testReinforce=true
      await click('reinforce')
      await p.getByLabel('Baralho para reforçar').selectOption(collection.cards[0].deck)
      await p.getByLabel('Incluir difíceis').check()
      await expect(p.locator('#reinforce-list .example-choice')).toHaveCount(1)
      await shot('reinforce')
      await p.locator('#reinforce-list .example-choice').tap()
      await p.getByLabel('Incluir trechos além do meu progresso').check()
      await p.locator('#other-lines .example-choice').filter({hasText:'新しい星'}).tap()
      await expect(p.locator('#attachment mark')).toHaveText('星')
      await shot('attachment')
      await click('save','#popup')
      await expect(p.locator('#reinforce-list')).toContainText('2 exemplos')
      await expect(p.getByLabel('Baralho para reforçar')).toHaveValue(collection.cards[0].deck)
      await expect(p.getByLabel('Incluir difíceis')).toBeChecked()
      await p.locator('#reinforce-list .example-choice').tap()
      await p.getByLabel('Incluir trechos além do meu progresso').check()
      await expect(p.locator('#other-lines .example-choice')).toHaveCount(1)
      await expect(p.locator('#other-lines .example-choice')).toContainText('星が見えた')
      const log=await p.evaluate(()=>JSON.parse(Nagi.journal()))
      const ex=log.examples.at(-1)
      assert.deepEqual([ex.card,ex.work,ex.pos,ex.sentence,ex.target,ex.offset16],['c1','w1',1,'新しい星。','星',3])
      for(const key of ['schedule','reviews','cards'])
        assert.deepEqual(log[key]??[],JSON.parse(before)[key]??[])
      await p.evaluate(s=>localStorage.setItem('journal',s),before)
      testReinforce=false
    }
    delete collection.examples[0].voice
    delete collection.reviews
    {
      const before=await p.evaluate(()=>Nagi.journal())
      longSample=true
      collection.works[0].narration='media/silence.wav'
      collection.works[0].subtitle='media/reading.srt'
      await p.reload()
      await click('library','#nav')
      await p.locator('#order').selectOption('fit')
      await expect(p.locator('.route-choice')).toContainText('Para acompanhar agora')
      await shot('routes')
      await click('coverage')
      await p.getByRole('button',{name:'Ver termos por frequência'}).tap()
      await expect(p.locator('.profile-words')).toContainText('海')
      longSample=false
      await shot('profile')
      await click('close','#popup')
      await click('cards','#nav')
      // A previously synced recording may still be downloading on this device.
      await p.evaluate(()=>{
        window.Nagi.driveStatus=()=>JSON.stringify({provider:'google',device:'self'})
        window.Nagi.driveData=()=>JSON.stringify({device:'self',peers:[{catalog:[
          {slot:'voice',id:'e1',kind:'Frase',title:'星',ext:'m4a',size:123,parts:['b'.repeat(64)]}
        ]}]})
      })
      await click('view-card')
      await expect(p.locator('#popup [data-action="original-audio"]')).toHaveCount(0)
      await click('close','#popup')
      await p.evaluate(()=>{delete window.Nagi.driveStatus;delete window.Nagi.driveData})
      await p.evaluate(async()=>{
        const buf=new Uint8Array(await (await fetch('media/silence.wav')).arrayBuffer())
        window.calls=[]
        window.Nagi.drive=(id,data)=>{
          const args=JSON.parse(data)
          window.calls.push(args)
          const value=args.preview?'data:audio/wav;base64,'+btoa(String.fromCharCode(...buf)):'media/recovered.m4a'
          queueMicrotask(()=>window.driveResult(id,JSON.stringify({value})))
        }
      })
      await p.locator('#recover-filtered').tap()
      await p.locator('#recover-search').tap()
      await expect(p.locator('.recover-card')).toContainText('星が見える')
      await expect(p.getByRole('button',{name:'Usar este áudio'})).toBeDisabled()
      await p.getByRole('button',{name:'Ouvir trecho'}).tap()
      await expect(p.getByRole('button',{name:'Usar este áudio'})).toBeEnabled()
      await shot('original')
      await click('close','#popup')
      assert.equal(await p.evaluate(()=>Nagi.journal()),before)
      await click('view-card')
      await click('original-audio','#popup')
      await p.locator('#recover-search').tap()
      await p.getByRole('button',{name:'Ouvir trecho'}).tap()
      await p.getByRole('button',{name:'Usar este áudio'}).tap()
      await expect(p.locator('.recover-card')).toContainText('Áudio adicionado')
      const calls=await p.evaluate(()=>window.calls)
      assert.deepEqual(calls.map(r=>r.preview),[true,true,false])
      assert.equal(calls[2].src,'media/silence.wav')
      assert.ok(Math.abs(calls[2].start-.38)<.001 && Math.abs(calls[2].end-1.61)<.001)
      assert.equal(await p.evaluate(()=>JSON.parse(Nagi.journal()).sampleEdits.e1.voice),'media/recovered.m4a')
      await click('close','#popup')
      await expect(p.locator('#recover-filtered')).toBeHidden()
      await p.evaluate(s=>localStorage.setItem('journal',s),before)
      delete collection.works[0].narration
      delete collection.works[0].subtitle
    }
    await p.reload()
    {
      await click('dict')
      await p.fill('#q','海')
      await click('find')
      await click('examples')
      await expect(p.locator('#other-lines')).toContainText('Nenhuma frase neste intervalo')
      await p.getByLabel('Incluir trechos além do meu progresso').check()
      await expect(p.locator('.example-choice')).toHaveCount(2)
      await p.getByLabel('Incluir escrita em hiragana').check()
      await expect(p.locator('.example-choice')).toHaveCount(3)
      await expect(p.locator('.example-choice').filter({hasText:'広い'})).toContainText('confira o sentido')
      await p.locator('.example-choice').filter({hasText:'見える'}).tap()
      await expect(p.locator('#sentence')).toHaveValue('🌊海が見える。')
      await expect(p.locator('#sentence')).toHaveAttribute('data-offset16','2')
      await expect(p.locator('#definition')).toContainText('mar')
      await click('close','#popup')
    }
    await click('review', '#nav')
    await expect(p.locator('.deck')).toBeVisible()
    await shot('decks')
    await click('begin')
    await click('answer')
    await expect(p.locator('#app')).toContainText('estrela')
    await expect(p.locator('[data-action="listen-card"]')).toBeVisible()
    await expect(p.locator('[data-action="listen-example"]')).toBeVisible()
    await expect(p.locator('.actions button')).toHaveCount(2)
    await click('listen-example')
    assert.equal(await p.evaluate(()=>window.spoken),'星が見える。')
    await click('listen-card')
    assert.equal(await p.evaluate(()=>window.spoken),'ほし')
    await shot('review')
    await click('good')
    await click('library', '#nav')
    await click('read')
    await expect(p.locator('#text')).toHaveText('青い海です。')
    await p.waitForTimeout(1200)
    await shot('reader')
    await click('index')
    await click('study-picks','#popup')
    await expect(p.locator('#study-picks .example-choice')).toHaveCount(2)
    await expect(p.locator('#study-picks')).not.toContainText('見える')
    await shot('study-picks')
    await p.locator('#study-picks .example-choice').filter({hasText:'うみ'}).tap()
    await expect(p.locator('#term')).toHaveValue('海')
    await expect(p.locator('#sentence')).toHaveValue('青い海です。')
    await expect(p.locator('#target')).toHaveValue('海')
    await expect(p.locator('#definition')).toContainText('mar')
    await click('close','#popup')
    await click('mine')
    await p.locator('#q').fill('海')
    await click('find', '#popup')
    await expect(p.locator('#term')).toHaveValue('海')
    await shot('entry')
    {
      await click('other-lines','#popup')
      await expect(p.locator('.example-choice')).toHaveCount(1)
      await p.getByLabel('Incluir trechos além do meu progresso').check()
      await p.locator('.example-choice').filter({hasText:'見える'}).tap()
      await expect(p.locator('#sentence')).toHaveValue('🌊海が見える。')
      await expect(p.locator('#text')).toHaveText('青い海です。')
    }
    await click('save', '#popup')
    {
      const mined=await p.evaluate(()=>JSON.parse(Nagi.journal()).examples.at(-1))
      assert.equal(mined.work,'w1')
      assert.equal(mined.pos,2)
      assert.equal(mined.target,'海')
      assert.equal(mined.offset16,2)
      assert.equal(mined.sentence,'🌊海が見える。')
    }
    await click('library')
    await p.evaluate(()=>{
      window.Nagi.cloudData=()=>JSON.stringify([{works:[{id:'w2',title:'夜の空',kind:'Vídeo',position:90,progress:'01:30',changed:1}],
        sessions:[{id:'history',work:'w2',stamp:2,seconds:90}],reviews:[],cards:{},examples:{}}])
    })
    await click('library','#nav')
    await p.locator('#shelf .work').filter({hasText:'夜の空'}).tap()
    await expect(p.locator('#popup')).toContainText('01:30')
    await expect(p.locator('#popup')).toContainText('1 min')
    await click('sync-lan','#popup')
    await expect(p.locator('.net-work')).toHaveCount(1)
    await click('sync-cloud')
    await shot('sync')
    if (width === 390 || width === 1024) {
      // Exercise the packaged WebView code, including an older WebView without structuredClone.
      await p.evaluate(() => {
        window.structuredClone = undefined
        Object.hasOwn = undefined
        const status = {device:'20000000-0000-4000-a000-000000000001',provider:'',last:0}
        let peers = [], first = true, mine, uploaded=false
        window.calls = []
        window.Nagi.driveStatus = () => JSON.stringify(status)
        window.Nagi.driveData = () => JSON.stringify({device:status.device,peers})
        window.Nagi.drive = (id, payload) => {
          const request = JSON.parse(payload)
          const respond = reply => queueMicrotask(() => window.driveResult(id,JSON.stringify(reply)))
          window.calls.push(request)
          switch (request.op) {
            case 'login':
              if(first) {first=false;return respond({error:'Nagi · Autorização cancelada.'})}
              status.provider = request.provider
              return respond({value:status})
            case 'begin':
              if(!request.interactive)return respond({error:'Nagi · Toque em “Sincronizar agora” para autorizar o Google Drive novamente.'})
              return respond({value:status})
            case 'sources':return respond({value:[{slot:'dictionary',id:'Teste',title:'Teste',kind:'Dicionário',stamp:'1:1'}]})
            case 'prepare':return respond({value:{size:42,ext:'gz'}})
            case 'digest':return respond({value:{sha:'b'.repeat(64)}})
            case 'release':return respond({value:true})
            case 'http':
              if(request.method==='POST')return respond({value:{id:request.json.name.endsWith('.bin')?'blob':'drive-id'}})
              if(request.method==='PATCH'&&request.source){uploaded=true;return respond({value:{id:'blob'}})}
              if(request.method==='PATCH'){mine=request.json;return respond({value:{id:'drive-id'}})}
              if(request.method==='GET'&&request.path.includes('spaces=appDataFolder'))
                return respond({value:{files:mine?[{name:'nagi-'+status.device+'.json',id:'drive-id',size:100},...(uploaded?[{name:'nagi-'+'b'.repeat(64)+'.bin',id:'blob',size:42}]:[])]:[]}})
              if(request.method==='GET'&&request.path.includes('alt=media'))return respond({value:mine})
              break
            case 'commit':
              if(!request.partial)status.last=request.last
              peers=request.peers
              return respond({value:true})
            case 'logout':
              status.provider=''
              peers=[]
              return respond({value:status})
          }
          respond({error:'Operação inesperada '+request.op})
        }
      })
      await click('drive-google')
      await expect(p.locator('#drive-message')).toContainText('cancelada')
      assert.equal(await p.evaluate(()=>window.calls.length),1)
      await click('drive-google')
      await expect(p.locator('#drive-message')).toContainText('progresso sincronizados')
      await expect(p.locator('.sync-account')).toContainText('Última sincronização')
      const writes=await p.evaluate(()=>window.calls.filter(c=>c.method==='POST'||c.method==='PATCH'))
      assert.equal(writes.filter(c=>c.source).length,1)
      assert.equal(writes.find(c=>c.source).source.key,'dictionary:Teste')
      assert.deepEqual(writes.at(-1).json.order,['Teste'])
      assert.equal(writes.at(-1).json.catalog.length,1)
      assert.equal(await p.locator('[data-action="drive-send"],[data-action="drive-pull"]').count(),0)
      assert.deepEqual(writes[0].json.parents,['appDataFolder'])
      assert.equal(writes[1].json.reviews.length,1)
      assert.equal(writes[1].provider,'google')
      await p.evaluate(()=>window.dispatchEvent(new Event('online')))
      await expect(p.locator('#drive-message')).toContainText('autorizar o Google Drive novamente')
      await click('drive-sync')
      await expect(p.locator('#drive-message')).toContainText('progresso sincronizados')
      assert.deepEqual(await p.evaluate(()=>window.calls.filter(c=>c.op==='begin').map(c=>c.interactive)),[false,true])
      assert.equal(await p.evaluate(()=>window.calls.filter(c=>c.op==='commit'&&!c.partial).length),2)
      assert.equal(await p.evaluate(()=>window.calls.filter(c=>c.source).length),1)
      await expect(p.locator('#toast')).not.toContainText('autorizar o Google Drive novamente')
      await shot('drive')
      await click('drive-out')
      await expect(p.locator('#drive-message')).toContainText('desconectada')
      await p.evaluate(()=>{delete Nagi.drive;delete Nagi.driveStatus;delete Nagi.driveData})
    }
    await click('sync-lan')
    await shot('rede')
    await p.locator('#net-query').fill('sem correspondência')
    await expect(p.locator('.net-work')).toBeHidden()
    await p.locator('#net-query').fill('海')
    await p.locator('.net-work').first().check()
    const key = '192.168.1.1:50001 1234567812345678-1234567890'
    await p.fill('#code', key)
    await click('connect')
    const sent = await p.evaluate(() => window.sent)
    assert.equal(sent.code, key)
    const d = sent.delta
    assert.deepEqual(d.lanWorks,['w1'])
    assert.deepEqual(d.narration,[])
    assert.equal(d.works.find(w=>w.id==='w1').path,'media/0.txt')
    for(const key of ['cards','examples','reviews','review_examples','sessions','session_metrics'])assert.deepEqual(d[key],[])
    assert.equal(d.study,undefined)
    assert.ok(d.works.every(w=>d.lanWorks.includes(w.id)||!w.path))
    await p.reload()
    await click('review', '#nav')
    await expect(p.locator('.deck')).toHaveCount(2)
    await expect(p.locator('#pending')).toContainText('pendente')
    await p.evaluate(() => {
      localStorage.clear()
    })
    connectedCollection = false
    await p.reload()
    await click('create')
    await p.locator('#term').fill('日本語')
    await p.locator('#definition').fill('língua japonesa')
    await click('save', '#popup')
    await expect(p.locator('#results')).toContainText('日本語')
    await p.locator('#check-cards').tap()
    await expect(p.locator('#issue')).toBeVisible()
    await expect(p.locator('#care-open')).toBeVisible()
    await p.locator('#care-open').tap()
    await expect(p.locator('#popup [data-action="listen-example"]')).toBeVisible()
    await click('listen-example','#popup')
    assert.equal(await p.evaluate(()=>window.spoken),'日本語')
    if(width===390){
      const baseline=await p.evaluate(()=>{
        const before=Nagi.journal()
        const state=JSON.parse(before)
        state.examples.push({...state.examples[0],id:'variant',sentence:'今は日本語です。',target:'日本語',offset16:0})
        Nagi.store(JSON.stringify(state))
        return before
      })
      await p.reload()
      await click('cards','#nav')
      await p.locator('#check-cards').tap()
      await p.locator('#issue').selectOption('spelling')
      await p.locator('[data-fix]').tap()
      const state=()=>p.evaluate(()=>JSON.parse(Nagi.journal()))
      assert.equal((await state()).sampleEdits.variant.offset16,2)
      await p.locator('#care-undo').tap()
      assert.equal((await state()).sampleEdits.variant.offset16,0)
      await p.locator('#care-open').tap()
      await p.locator('[data-place="1"][data-to="0"]').first().tap()
      await expect(p.locator('.card-preview .jp').first()).toContainText('今は日本語です。')
      await p.locator('#last-order').tap()
      assert.equal((await state()).cards[0].exampleOrder,'')
      assert.deepEqual((await state()).reviews,JSON.parse(baseline).reviews)
      await p.evaluate(before=>Nagi.store(before),baseline)
    }
    await p.evaluate(()=>{
      const db=JSON.parse(Nagi.journal())
      Object.assign(db.examples[0],{voice:'media/original.m4a',sentence:'）日本語の\n練習で 日本語です。'})
      db.examples[0].offset16=db.examples[0].sentence.lastIndexOf('日本語')
      Nagi.store(JSON.stringify(db))
    })
    await p.reload()
    await click('cards','#nav')
    await click('view-card')
    await click('edit-card', '#popup')
    await p.evaluate(()=>{ Nagi.drive=(id,json)=>{
      window.clipRequest=JSON.parse(json)
      window.driveResult(id,JSON.stringify({value:'media/enhanced.m4a'}))
    }})
    const repair=async name=>p.getByRole('button',{name,exact:true}).tap({timeout:3000})
    await repair('Corrigir formatação')
    await expect(p.locator('#sentence')).toHaveValue('日本語の練習で日本語です。')
    await repair('Comparar voz e original')
    await repair('Usar voz realçada')
    assert.equal(await p.evaluate(()=>window.clipRequest.enhance&&window.clipRequest.whole),true)
    assert.equal(await p.evaluate(()=>JSON.parse(Nagi.journal()).examples[0].voice),'media/original.m4a')
    await shot('repair')
    await p.locator('#definition').fill('idioma japonês')
    await click('save', '#popup')
    const fixed=await p.evaluate(()=>JSON.parse(Nagi.journal()).examples[0])
    assert.equal(fixed.voice,'media/enhanced.m4a')
    assert.equal(fixed.offset16,'日本語の練習で'.length)
    await click('view-card')
    await click('edit-card','#popup')
    await repair('Comparar voz e original')
    await repair('Restaurar original')
    await click('save','#popup')
    assert.equal(await p.evaluate(()=>JSON.parse(Nagi.journal()).examples[0].voice),'media/original.m4a')
    await click('view-card')
    await expect(p.locator('#popup')).toContainText('idioma japonês')
    await click('trash-card', '#popup')
    await expect(p.locator('#results')).toContainText('0 cartões')
    await p.locator('#settings').tap()
    await click('tools')
    await click('trash')
    await click('recover')
    await click('review', '#nav')
    await click('batch')
    await p.locator('#batch').fill('海\tうみ\tmar\n海\tうみ\tmar\n朝\tあさ\tmanhã')
    await expect(p.locator('#batch-info')).toContainText('2 para importar')
    await click('batch-save', '#popup')
    await expect(p.locator('#results')).toContainText('3 cartões')
    await click('review', '#nav')
    await click('deck-options')
    await p.locator('#pref-newMax').fill('1')
    await p.locator('#pref-front').selectOption('Palavra')
    await p.locator('#pref-grades').selectOption('Quatro')
    await click('save-options', '#popup')
    await expect(p.locator('.deck .num')).toHaveText('1')
    await click('begin')
    await expect(p.locator('.term')).toBeVisible()
    await click('answer')
    await click('easy')
    await p.reload()
    await click('review', '#nav')
    await expect(p.locator('.deck .num')).toHaveText('0')
    await click('home', '#nav')
    await click('progress')
    await click('area')
    await click('topic')
    await expect(p.locator('#popup')).toBeVisible()
    await click('prioritize', '#popup')
    await p.locator('#scope').selectOption('Prioridades')
    await expect(p.locator('#topics button')).toHaveCount(1)
    await click('home', '#nav')
    await click('add-work')
    await click('import', '#popup')
    assert.equal(await p.evaluate(() => window.picked.kind), 'library')
    await p.evaluate(() =>
      window.filesDone(
        'library',
        JSON.stringify([
          { id: 'test', title: 'Local', path: 'media/0.txt', kind: 'Novel', changed: Date.now() },
        ]),
        '',
      ),
    )
    await expect(p.locator('.work')).toHaveCount(1)
    await click('read')
    await expect(p.locator('#text')).toHaveText('青い海です。')
    await click('after')
    await click('mark')
    await click('pref')
    await p.locator('#pref-vertical').check()
    await click('save-options', '#popup')
    await expect(p.locator('#text')).toHaveClass(/vertical/)
    await click('library')
    await p.reload()
    await click('read')
    await expect(p.locator('#text')).toHaveText('次の行。')
    await click('index')
    await expect(p.locator('#popup')).toContainText('Marcadores')
    await click('close', '#popup')
    await click('library')
    await click('work')
    await click('trash-work', '#popup')
    await expect(p.locator('.work')).toHaveCount(0)
    await click('cards', '#nav')
    await expect(p.locator('#work-filter')).toHaveCount(0)
    await click('review', '#nav')
    await click('new-deck')
    await p.locator('#new-deck').fill('Japonês')
    await click('save-deck', '#popup')
    await expect(p.locator('.deck')).toHaveCount(2)
    await p.evaluate(() =>
      window.filesDone(
        'library',
        JSON.stringify([
          { id: 'comic', title: 'Livro', path: 'media/1234-abcd.epub', kind: 'Mangá', changed: Date.now() },
        ]),
        '',
      ),
    )
    await click('read')
    await expect(p.locator('#position')).toHaveText('Página 1 / 4')
    await click('pref')
    await p.locator('#pref-spread').check()
    await click('save-options', '#popup')
    await expect(p.locator('.page.second')).toBeVisible()
    await click('after')
    await expect(p.locator('#position')).toHaveText('Página 3 / 4')
    await p.locator('.page.selected').evaluate(img=>img.decode())
    await p.evaluate(()=>{window.Nagi.readBubbles=(jpeg,id)=>window.bubblesDone(id,[{box:[.2,.1,.8,.9],text:'本文'}])})
    await click('edit-page')
    await p.locator('[data-read]').tap()
    await p.locator('[data-body="0"]').fill('修正')
    await p.locator('[data-keep="0"]').tap()
    await p.locator('[data-read]').tap()
    await expect(p.locator('[data-body="0"]')).toHaveValue('修正')
    await click('close','#popup')
    await expect(p.locator('#text')).toHaveText('修正')
    await expect(p.locator('[data-action=after]')).toBeDisabled()
    await click('mine')
    await expect(p.locator('#crop')).toBeVisible()
    await p.locator('#edit-media summary').tap()
    await p.locator('#edit-media [data-cmd=show]').tap()
    await expect(p.locator('#edit-media .shot canvas')).toBeVisible()
    await p.locator('#edit-media [data-opt=noise]').check()
    await p.locator('#edit-media [data-cmd=apply]').tap()
    await expect(p.locator('#edit-media [role=status]')).toContainText('Ajustes prontos')
    assert.ok(await p.locator('#sample-media').evaluate(el=>el._prepared.startsWith('data:image/jpeg;')))
    await p.locator('#edit-media [data-cmd=reset]').tap()
    await click('close', '#popup')
    await click('library')
    await click('home', '#nav')
    await click('progress')
    await p.locator('#level').selectOption('N2')
    await expect(p.locator('#study-total')).toContainText('1.778')
    await p.locator('[data-action="area"][data-i="grammar"]').tap()
    await expect(p.locator('#study-total')).toContainText('123')
    await expect(p.locator('#scope option').last()).toContainText('Nos exemplos')
    await click('topic')
    await expect(p.locator('#popup .meaning')).toBeVisible()
    await click('close', '#popup')
    await p.locator('[data-action="area"][data-i="kanji"]').tap()
    await expect(p.locator('#study-total')).toContainText('398')
    await p.locator('#query').fill('海') // search includes related words
    await p.locator('#query').fill('')
    await click('topic')
    await expect(p.locator('#popup')).toContainText('traço')
    await click('close','#popup')
    await p.locator('[data-action="study-path"][data-i="joyo"]').tap()
    await expect(p.locator('#study-total')).toContainText('2.136')
    await p.locator('.study-path').evaluate(e=>e.scrollIntoView({block:'start'}))
    if(width===390)await p.locator('#toast').waitFor({state:'hidden'})
    await shot('joyo')
    await p.locator('#level').selectOption('1º ano')
    await expect(p.locator('#study-total')).toContainText('80')
    await p.locator('#query').fill('一')
    await click('topic')
    await expect(p.locator('#popup')).toContainText('Palavras com este kanji')
    await expect(p.locator('#popup')).toContainText('音読み')
    await click('close','#popup')
    await p.evaluate(()=>{
      window.Nagi.catalogue=()=>true
      window.chapterQueries=[]
      window.Nagi.drive=(id,json)=>{
        const data=JSON.parse(json)
        window.chapterQueries.push(data)
        const value=data.op==='episodeChapters'
          ? {duration:1440,chapters:[{start_time:3,end_time:93,tags:{title:'OP'}},{start_time:93,end_time:162,tags:{title:'Part A'}},{start_time:165,end_time:193,tags:{title:'Recap'}}]}
          : {results:[{skipType:'ed',interval:{startTime:1300,endTime:1390},episodeLength:1440}]}
        queueMicrotask(()=>window.driveResult(id,JSON.stringify({value})))
      }
      window.filesDone('library',JSON.stringify([1,2].map(n=>({
        alternatives:n===1?[{path:'media/first.srt',name:'first.srt'},{path:'media/second.srt',name:'second.srt'}]:undefined,
        id:'movie-'+n,title:'Hoshizora 第'+n+'話',path:'media/test'+n+'.mp4',kind:'Vídeo',changed:Date.now()
      }))), '')
    })
    await expect(p.locator('#previews button')).toHaveCount(2)
    await expect(p.locator('#previews button').first().locator('small')).toHaveCount(3)
    await p.locator('#previews button').first().tap()
    await expect(p.locator('#catalog-provider option')).toHaveCount(3)
    const confirm=p.locator('#catalog-confirm')
    await expect(confirm).toBeDisabled()
    await expect(p.locator('#catalog-items img')).toHaveCount(1)
    await p.locator('.catalog-option').last().tap()
    await expect(confirm).toHaveText('Confirmar em 2 partes')
    await confirm.tap()
    const imported=await p.evaluate(()=>JSON.parse(Nagi.journal()).works.filter(w=>w.id.startsWith('movie-')))
    assert.deepEqual(imported.map(w=>w.title).sort(),['星空の夜 第1話','星空の夜 第2話'])
    assert.ok(imported.every(w=>w.details.identity.result.key==='anilist:2'))
    await p.waitForFunction(()=>window.chapterQueries.filter(q=>q.op==='skipTimes').length===2)
    const episodes=await p.evaluate(()=>window.chapterQueries.filter(q=>q.op==='skipTimes'))
    assert.deepEqual(episodes.map(q=>q.episode).sort(),[1,2])
    assert.ok(episodes.every(q=>q.mal===42 && q.duration===1440 && !q.src))
    await p.locator('#shelf article').filter({hasText:'星空の夜 第1話'}).locator('[data-action="work"]').tap()
    await click('chapters','#popup')
    await expect(p.locator('#episode-status')).toContainText('Abertura · 0:03 – 1:33')
    await expect(p.locator('#episode-status')).toContainText('Encerramento · 21:40 – 23:10')
    await p.locator('#scan-all').tap()
    await expect(p.locator('#episode-status')).toContainText('2 de 2 vídeos')
    await click('close','#popup')
    await p.locator('.work').filter({hasText:'星空の夜 第1話'}).tap()
    const setTime=sec=>p.locator('#player').evaluate((player,sec)=>{
      Object.defineProperty(player,'currentTime',{configurable:true,writable:true,value:sec})
      player.dispatchEvent(new Event('timeupdate'))
    },sec)
    const skip=p.locator('.episode-skip')
    await p.locator('#player').evaluate(v=>{
      Object.defineProperty(v,'readyState',{value:3,configurable:true})
      Object.defineProperty(v,'duration',{value:1440,configurable:true})
    })
    await setTime(4.4)
    await p.locator('[data-save]').tap()
    await p.locator('[data-lines]').tap()
    await expect(p.locator('#popup [data-t="0"]')).toHaveValue('日本語1')
    await p.locator('[data-seek="0"]').tap()
    assert.equal(await p.locator('#player').evaluate(v=>v.currentTime),4)
    await p.locator('[data-lines]').tap()
    await p.locator('[data-create="0"]').tap()
    await expect(p.locator('#sentence')).toHaveValue('日本語1')
    await expect(p.locator('#clip-start')).toHaveValue('4.00')
    await expect(p.locator('#edit-media summary')).toBeVisible()
    await p.locator('#edit-media summary').tap()
    await expect(p.locator('#edit-media [data-cmd=rank]')).toBeVisible()
    await p.locator('#edit-media [data-opt=enhance]').check()
    await p.locator('#edit-media [data-cmd=apply]').tap()
    await expect(p.locator('#clip-enhance')).toBeChecked()
    await click('close','#popup')
    await setTime(2)
    await expect(skip).toBeHidden()
    await setTime(3)
    await expect(skip).toHaveText('Pular abertura')
    await skip.tap()
    assert.equal(await p.locator('#player').evaluate(v=>v.currentTime),93)
    await expect(skip).toBeHidden()
    await p.locator('.episode-nav button').filter({hasText:'Parte A'}).tap()
    assert.equal(await p.locator('#player').evaluate(v=>v.currentTime),93)
    await setTime(170)
    await expect(skip).toHaveText('Pular recapitulação')
    await skip.tap()
    assert.equal(await p.locator('#player').evaluate(v=>v.currentTime),193)
    await setTime(1325)
    await expect(skip).toHaveText('Pular encerramento')
    await skip.tap()
    assert.equal(await p.locator('#player').evaluate(v=>v.currentTime),1390)
    await expect(skip).toBeHidden()
    await p.locator('[data-next]').tap()
    await p.locator('#next-part').tap()
    await expect(p.locator('#app h2').first()).toContainText('第2話')
    await p.reload()
    await click('library','#nav')
    await expect(p.locator('#app')).toContainText('星空の夜')
    assert.deepEqual(errors, [])
    console.log(width, 'OK · revisão, leitura, consulta, criação, envio, persistência')
    await p.close()
  }
} finally {
  await browser.close()
}

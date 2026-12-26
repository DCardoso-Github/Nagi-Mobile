import test from 'node:test'
import assert from 'node:assert/strict'
import {activity} from '../android/activity.js'
import {collection, synchronize, VAULT, keyOf} from '../android/drive.js'
import {publishJournal} from '../android/journalSync.js'
import {mergeStudy, recordStudy, restoreStudy} from '../android/studySync.js'
import {combine} from '../android/sync.js'

const mobile='20000000-0000-4000-a000-000000000001'
const desktop='10000000-0000-4000-a000-000000000002'
const journal=()=>({
  library:[],cards:[],works:[],examples:[],reviews:[],review_examples:[],
  edits:{},sampleEdits:{},trash:{},prefs:{grades:'Dois'},decks:{},
})
const db={works:[],cards:[],examples:[]}
const manifest=(device,log,peers=[])=>publishJournal({device,vault:VAULT,peers},log,db,peers)

function providerMock(provider){
  const google=provider==='google', files=new Map(), writes=[]
  let seq=0
  const http=p=>{
    assert.equal(p.provider,provider)
    const {method,path}=p
    if(path==='/v1.0/me/drive/special/approot')return {id:'root'}
    if(method==='GET'&&path.includes(google?'?spaces=appDataFolder':'root/children?'))
      return {[google?'files':'value']:[...files.values()].map(({id,name,size})=>({id,name,size}))}
    if(method==='POST'){
      assert.ok(google)
      assert.deepEqual(p.json.parents,['appDataFolder'])
      const id=String(++seq)
      files.set(p.json.name,{id,name:p.json.name,size:0})
      return {id}
    }
    if(method==='GET'){
      const id=path.match(google?/files\/(\d+)\?alt=media/:/items\/(\d+)\/content/)[1]
      return structuredClone([...files.values()].find(f=>f.id===id).data)
    }
    assert.equal(method,google?'PATCH':'PUT')
    const name=google?[...files.values()].find(f=>f.id===path.match(/files\/(\d+)\?uploadType=media/)[1]).name:
      path.match(/items\/root:\/(nagi-[^:]+):\/content/)[1]
    const data=structuredClone(p.json||p.source)
    const id=files.get(name)?.id||String(++seq)
    files.set(name,{id,name,data,size:p.source?(p.source.bytes||42):JSON.stringify(data).length})
    writes.push(name)
    return {id}
  }
  return {http,writes,files}
}

for(const provider of ['google','microsoft']){
  test(provider+' · bibliotecas, cartões e revisões convergem sem repetir votos ou enviar caminhos',async()=>{
    const store=providerMock(provider)
    function client(device,log){
      let known=[]
      let audio=null
      const io=(op,p)=>{
        if(op==='sources')return audio?[audio]:[]
        if(op==='exchange')return publishJournal(p,log,db,known)
        if(op==='http')return store.http(p)
        if(op==='commit'){known=p.peers;restoreStudy(log,db,known);return true}
        if(op==='prepare')return {size:42,ext:'m4a'}
        if(op==='digest')return {sha:'f'.repeat(64)}
        if(op==='release')return
        if(op==='cached')return false
        if(op==='finish'){audio=p.item;return {id:p.item.id,path:'media/frase.m4a'}}
        assert.fail(op)
      }
      return {sync:job=>synchronize(io,{device,provider},job),get peers(){return known}}
    }
    const a=journal(), b=journal()
    a.library.push({id:'w',kind:'Vídeo',title:'第1話',path:'media/privado.mp4'})
    a.cards.push({id:'c',term:'声',reading:'こえ',source:'辞典',deck:'Voz',kind:'term',definition:'voz',labels:'N5 fala',rich:'<b>voz</b>',created:1})
    a.examples.push({id:'e',card:'c',work:'w',sentence:'声です',offset16:0,target:'声',voice:'media/privado.m4a',pos:1,created:1})
    a.reviews.push({id:'r',card:'c',stamp:1234,grade:3,duration:440,due:90000,stability:5,difficulty:2})
    a.review_examples.push({review:'r',example:'e'})
    a.prefs.retention=93
    a.decks.Voz={reviewMax:12,auto:false,order:'Alternar'}
    recordStudy(a,'')
    recordStudy(a,'Voz')
    const first=client(mobile,a),second=client(desktop,b)
    await first.sync()
    assert.equal(store.writes.length,1)
    const own=first.peers[0]
    assert.doesNotMatch(JSON.stringify(own),/privado/)
    assert.equal(own.works[0].title,'第1話')
    assert.equal(own.reviews[0].example,'e')
    await second.sync()
    const c=combine(db,b,second.peers).cards[0]
    assert.deepEqual([c.due,c.reps,c.labels,c.rich],[90000,1,'N5 fala','<b>voz</b>'])
    assert.equal(b.prefs.grades,'Dois')
    assert.equal(b.prefs.retention,93)
    assert.equal(b.decks.Voz.reviewMax,12)
    assert.equal(b.decks.Voz.auto,false)
    b.prefs.grades='Quatro'
    recordStudy(b,'')
    b.edits.c={labels:'N4',definition:'som'}
    await second.sync()
    await first.sync()
    assert.equal(a.prefs.grades,'Quatro')
    assert.equal(combine(db,a,first.peers).cards[0].labels,'N4')
    const writes=store.writes.length
    await first.sync()
    assert.equal(store.writes.length,writes)
    assert.equal(combine(db,a,first.peers).cards[0].reps,1)
    assert.equal((await first.sync({upload:[{slot:'voice',id:'e',title:'声',kind:'Frase'}]})).catalog.length,1)
    assert.equal((await second.sync()).downloaded[0].path,'media/frase.m4a')
    assert.equal((await second.sync()).downloaded.length,0)
    assert.equal(store.writes.filter(x=>x.endsWith('.bin')).length,1)
  })
}

test('Ajustes por baralho, restauração e conflitos têm resultado independente da ordem',()=>{
  const a=journal()
  restoreStudy(a,{settings:[{key:'review.schedule',value:'{"four":true,"retention":94}'}],options:{N3:{newDaily:6}}},[])
  assert.equal(a.prefs.grades,'Quatro')
  assert.equal(a.decks.N3.newMax,6)
  recordStudy(a,'N3',true)
  const remote=manifest(mobile,a)
  const b=journal()
  restoreStudy(b,{options:{N3:{newDaily:7}}},[remote])
  assert.equal(b.decks.N3,undefined)
  const schedule={schedule:{updated:1,value:{retention:80}}}
  assert.deepEqual(mergeStudy(schedule,a.study),mergeStudy(a.study,schedule))
})
test('Não substitui um manifesto inválido nem confirma alterações sem resposta do provedor',async()=>{
  const mock=providerMock('google')
  mock.files.set('bad',{id:'1',name:'nagi-'+mobile+'.json',size:99,data:{version:0}})
  await assert.rejects(synchronize((op,p)=>{assert.equal(op,'http');return mock.http(p)},{device:mobile,provider:'google'}),/incompatível/)
  assert.equal(mock.writes.length,0)
})

test('Primeira conexão inclui o pacote da rede e respeita dados já sincronizados',()=>{
  const log=journal()
  const data={...db,cards:[{id:'card',sense:'jp',term:'空',created:10,word_audio:'media/palavra.m4a'}],
    tags:[{card:'card',labels:'céu'}],card_format:[{card:'card',definition:'<b>céu</b>'}],
    settings:[{key:'suspended:card'}],reviews:[{card:'card',stamp:21,id:'vote',grade:3}],
    review_examples:[{review:'vote',example:'example'}],
    examples:[{id:'example',card:'card',voice:'media/som.m4a',sentence:'空です。'}]}
  const p={device:mobile,vault:VAULT}
  const first=publishJournal(p,log,data,[])
  assert.equal(first.cards.card.body.suspended,1)
  assert.equal(first.cards.card.body.labels,'céu')
  assert.equal(first.reviews[0].example,'example')
  assert.doesNotMatch(JSON.stringify(first),/media\//)
  const other={...first,device:desktop}
  other.cards.card.body.labels='nuvem'
  const next=publishJournal({...p,peers:[other]},log,data,[])
  assert.equal(next.cards.card,undefined)
  log.edits.card={definition:'firmamento',exampleOrder:'["example"]'}
  const edited=publishJournal({...p,peers:[other]},log,data,[])
  assert.equal(edited.cards.card.body.labels,'nuvem')
  assert.equal(edited.cards.card.body.definition,'firmamento')
  assert.equal(edited.cards.card.body.exampleOrder,'["example"]')
  assert.equal(edited.reviews.length,first.reviews.length)
})

test('o catálogo e o cliente de nuvem excluem originais e anexos de obras',async()=>{
  for(const provider of ['google','onedrive'])for(const slot of ['work','cover','narration','subtitle']){
    assert.deepEqual(collection([{catalog:[{slot,id:'w'}]}]),[])
    for(const job of [{upload:[{slot,id:'w'}]},{download:[slot+':w']}])
      await assert.rejects(synchronize(()=>assert.fail('rede acessada'),{provider,device:mobile},job),/rede local/)
  }
})
test('uma obra do celular viaja sem arquivo e conserva sessões e marcadores sem duplicação',()=>{
  const a=journal()
  a.library.push({id:'w',title:'空',kind:'Vídeo',path:'media/private.mp4',changed:8})
  a.works.push({id:'w',title:'空',kind:'Vídeo',changed:9,position:42.5,progress:'00:42'})
  a.sessions=[{id:'s',work:'w',seconds:42,stamp:10}]
  a.session_metrics=[{session:'s',listening:39,pages:2,chars:300}]
  a.marks={w:[{position:9,label:'朝'}]}
  a.markedAt={w:10}
  const peer=manifest(mobile,a)
  assert.ok(!JSON.stringify(peer).includes('private.mp4'))
  const merged=activity(db,journal(),[peer,peer])
  assert.equal(merged.works.length,1)
  assert.equal(merged.works[0].position,42.5)
  assert.deepEqual(merged.works[0].marks,[{pos:9,label:'朝'}])
  assert.equal(merged.sessions.length,1)
  assert.equal(merged.sessions[0].listening,39)
  assert.equal(merged.sessions[0].chars,300)
})

for(const provider of ['google','microsoft']){
  test(provider+' · sincroniza recursos e alterações de preferências sem seleção e sem reenvios',async()=>{
    const {http,writes,files}=providerMock(provider)
    const dictionary=(title,enabled)=>({slot:'dictionary',id:title,kind:'Dicionário',title,enabled})
    const entries=[dictionary('Words',1),dictionary('Frequency',0),
      ...['word','voice','image','bank','work','cover','narration','subtitle'].map(slot=>({
        title:slot,id:slot==='bank'?'pronunciation':slot,kind:slot,slot,local:'media/private.mp4'
      }))]
    function client(device,local){
      let states=[], order=[], complete=0
      const io=(op,p)=>{
        if(op==='http')return http(p)
        if(op==='exchange')return {version:1,device,vault:VAULT,cards:{word:{}},examples:{voice:{},image:{}},reviews:[],works:[]}
        if(op==='sources')return local
        if(op==='prepare')return {ext:p.key.startsWith('dictionary:')?'gz':p.key.startsWith('bank:')?'db':p.key.startsWith('image:')?'jpg':'opus',size:42}
        if(op==='digest')return {sha:String(entries.findIndex(x=>keyOf(x)===p.key)).repeat(64)}
        if(op==='release')return
        if(op==='cached')return false
        if(op==='finish'){local.push(p.item);return p.item}
        if(op==='commit'){
          if(!p.partial)complete++
          states=p.states
          order=p.order
          for(const d of local.filter(x=>x.slot==='dictionary'))d.enabled=states.find(s=>s.title===d.id)?.enabled
          local.sort((a,b)=>order.indexOf(a.id)-order.indexOf(b.id))
          return true
        }
        assert.fail(op)
      }
      return {sync:()=>synchronize(io,{device,provider},{mobile:device===mobile}),local,get order(){return order},get complete(){return complete}}
    }
    const a=client(desktop,structuredClone(entries)),b=client(mobile,[])
    await a.sync()
    assert.equal(writes.filter(n=>n.endsWith('.bin')).length,6)
    assert.ok(!JSON.stringify([...files.values()]).includes('private.mp4'))
    assert.equal((await b.sync()).downloaded.length,6)
    assert.deepEqual(b.order,['Words','Frequency'])
    const lookup=(client,id)=>client.local.find(x=>x.id===id)
    assert.equal(lookup(b,'Frequency').enabled,false)
    assert.equal(b.complete,1)
    lookup(b,'Frequency').enabled=true
    a.local.reverse()
    await a.sync()
    await b.sync()
    await a.sync()
    assert.deepEqual(b.order,['Frequency','Words'])
    assert.equal(lookup(a,'Frequency').enabled,true)
    assert.equal((await b.sync()).downloaded.length,0)
    assert.equal(writes.filter(n=>n.endsWith('.bin')).length,6)
    const block=writes.find(n=>n.endsWith('.bin'))
    files.delete(block)
    await a.sync()
    assert.equal(writes.filter(n=>n.endsWith('.bin')).length,7)
  })
}

test('Uma interrupção no banco mantém os 50 dicionários e retoma só os blocos faltantes',async()=>{
  const store=providerMock('google'), chunk=4*1024*1024, bytes=1889503232
  const packages=Array.from({length:50},(_,i)=>({
    slot:'dictionary',id:'辞典'+i,title:'辞典'+i,enabled:i<33,kind:'Dicionário',stamp:'123:400'
  }))
  const bank={slot:'bank',id:'pronunciation',title:'Banco',kind:'Áudio',stamp:'456:789'}
  const sources=[...packages,bank], sent=new Set(), installed=new Set()
  let interrupted=true, completed=0, prepared=0
  const io=receiver=>(cmd,p)=>{
    if(cmd==='http'){
      if(p.source?.key==='bank:pronunciation'){
        if(p.source.index===350&&interrupted){interrupted=false;throw Error('offline')}
        assert.ok(!sent.has(p.source.index))
        sent.add(p.source.index)
        p.source.bytes=Math.min(chunk,bytes-p.source.index*chunk)
      }
      return store.http(p)
    }
    if(cmd==='exchange')return {version:1,device:p.device,vault:VAULT,cards:{},examples:{},reviews:[],works:[]}
    if(cmd==='sources')return receiver?[]:sources
    if(cmd==='prepare'){
      prepared++
      return p.key.startsWith('bank:')?{ext:'db',size:bytes}:{ext:'gz',size:42}
    }
    if(cmd==='digest'){
      const n=sources.findIndex(a=>keyOf(a)===p.key)*10000+p.index
      return {sha:n.toString(16).padStart(64,'0')}
    }
    if(cmd==='release'||cmd==='cached')return false
    if(cmd==='finish'){installed.add(p.item.id);return true}
    if(cmd==='commit'){
      if(!p.partial)completed++
      assert.deepEqual(p.order,packages.map(d=>d.id))
      assert.equal(p.states.filter(s=>s.enabled).length,33)
      assert.equal(p.states.filter(s=>!s.enabled).length,17)
      return true
    }
    assert.fail(cmd)
  }
  const sync=()=>synchronize(io(false),{provider:'google',device:desktop})
  await assert.rejects(sync(),/offline/)
  assert.equal(completed,0)
  assert.equal(store.files.get('nagi-'+desktop+'.json').data.catalog.length,50)
  await sync()
  assert.equal(sent.size,Math.ceil(bytes/chunk))
  assert.equal(prepared,52)
  await synchronize(io(true),{device:mobile,provider:'google'},{mobile:true})
  assert.equal(installed.size,51)
  assert.equal(completed,2)
})

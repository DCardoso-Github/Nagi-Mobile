import {collection,keyOf,synchronize} from './drive.js'
import {publishJournal} from './journalSync.js'
import {btn,icon,esc} from './ui.js'
const status=()=>JSON.parse(Nagi.driveStatus?.()||'{}')
const cache=()=> {
  const info=status()
  if(!info.provider)return []
  const saved=JSON.parse(Nagi.driveData?.()||'{}')
  return saved.device===info.device?saved.peers||[]:[]
}
let seq=0,busy=false,code='',local=[],remote=[],message=''
const requests=new Map()
export function native(op,data={}){
  return new Promise((resolve,reject)=>{
    const id=++seq
    requests.set(id,{resolve,reject})
    Nagi.drive(id,JSON.stringify({...data,op}))
  })
}
window.driveResult=(id,data)=>{
  const task=requests.get(id)
  if(!task)return
  requests.delete(id)
  const {error,value}=JSON.parse(data)
  if(error)task.reject(new Error(error))
  else task.resolve(value)
}
export const account=()=>status().provider
export const drivePeers=cache
export const running=()=>busy
const size=n=>n<1048576?Math.ceil(n/1024)+' KB':(n/1048576).toLocaleString('pt-BR',{maximumFractionDigits:1})+' MB'
const state=()=>{
  const note=document.querySelector('#drive-message')
  if(note)note.innerHTML=code?'<b>'+esc(code)+'</b>'+btn('drive-verify','Autorizar na Microsoft','sub'):esc(message)
}
window.driveCode=v=>{code=v;state()}
export function catalog(){
  try{return collection(cache())}catch{return []}
}
function items(shelf,cards,examples){
  const rows=[]
  function add(slot,w,path,kind=w.kind,title=w.title){
    if(path)rows.push({slot,id:w.id,kind,title,local:path})
  }
  const terms=new Map()
  for(const c of cards){terms.set(c.id,c.term);add('word',c,c.word_audio,'Pronúncia',c.term)}
  for(const e of examples)if(terms.has(e.card)){
    add('voice',e,e.voice,'Frase',terms.get(e.card));add('image',e,e.image,'Imagem',terms.get(e.card))
  }
  for(const {title} of JSON.parse(Nagi.dictionaries?.()||'[]'))rows.push({id:title,title,kind:'Dicionário',slot:'dictionary'})
  if(Nagi.hasVoice?.())rows.push({id:'pronunciation',slot:'bank',title:'Banco de pronúncias',kind:'Áudio'})
  return rows
}
export function panel(shelf,cards,examples){
  const {provider,last,ms}=status()
  let controls=''
  if(provider){
    const published=catalog()
    const here=items(shelf,cards,examples), installed=new Set(here.map(keyOf)), sent=new Set(published.map(keyOf))
    local=here.filter(a=>!sent.has(keyOf(a)))
    remote=published.filter(a=>!installed.has(keyOf(a)))
    const group=(label,rows,op)=>rows.length?'<details class="drive-group"><summary>'+label+' · '+rows.length+'</summary><div>'+
      rows.map((a,i)=>'<div class="row"><span>'+esc(a.title)+'<small>'+esc(a.kind)+(a.size?' · '+size(a.size):'')+'</small></span>'+btn(op,op==='drive-pull'?'Baixar':'Enviar', 'sub',(op==='drive-pull'?remote:local).indexOf(a))+'</div>').join('')+'</div></details>':''
    controls='<h2>'+ (provider==='google'?'Google Drive':'OneDrive') +'</h2><small>'+(last?'Última sincronização · '+new Date(last).toLocaleString('pt-BR'):'Primeira sincronização pendente')+'</small>'+
      btn('drive-sync',icon('refresh')+' Sincronizar agora','primary')+
      btn('drive-out','Desconectar conta','link')+
      '<div class="sync-section">Arquivos opcionais</div>'+
      [['Dicionários',['dictionary']],['Pronúncias e áudio',['bank','word','voice']],['Imagens dos cartões',['image']]].map(([name,slots])=>{
        const send=local.filter(r=>slots.includes(r.slot)),pull=remote.filter(r=>slots.includes(r.slot))
        return '<div class="sync-option"><b>'+name+'</b>'+(pull.length+send.length?
          group('Baixar',pull,'drive-pull')+group('Enviar',send,'drive-send'):'<small>Nenhum arquivo pendente</small>')+'</div>'
      }).join('')
  }else controls='<h2>Conectar uma conta</h2><p class="hint">Escolha onde guardar os dados de estudo.</p>'+
      btn('drive-google',icon('google')+' Google Drive','connect-brand')+btn('drive-ms',icon('sync')+' Microsoft OneDrive','connect-brand')+
      (ms===false?'<small>O login da Microsoft aguarda o registro do aplicativo.</small>':'')
  return '<div class="eyebrow">Nuvem</div>'+controls+'<div class="hint" role="status" id="drive-message">'+esc(message)+'</div>'
}
export async function run(op,index,ctx){
  if(op==='drive-verify'){Nagi.verifyMicrosoft();return}
  if(busy)return ctx.notify('Uma sincronização já está em andamento.')
  busy=true;message='Conectando…';state()
  const {db,log}=ctx
  try{
    if(op==='drive-out'){await native('logout');message='Conta desconectada.';return}
    const info=op==='drive-google'||op==='drive-ms'?await native('login',{provider:op==='drive-ms'?'microsoft':'google'}):status()
    code=''
    if(!info.provider)return
    const before=cache(),snapshot=structuredClone(log)
    const upload=op==='drive-send'?[local[index]]:[]
    const download=op==='drive-audio'?[index]:op==='drive-pull'?[keyOf(remote[index])]:[]
    const io=(method,p)=>{
      if(method==='exchange')return publishJournal(p,snapshot,db,before)
      if(method==='prepare')p.local=upload.find(a=>keyOf(a)===p.key)?.local
      return native(method,p)
    }
    message='Sincronizando cartões e revisões…';state()
    const result=await synchronize(io,info,{upload,download},(name,n,total)=>{
      message=name+' · '+Math.round(n*100/total)+'%';state()
    })
    const live=ctx.log
    // Acknowledge only edits from this exact snapshot. A change made during the upload must survive.
    const own=cache().find(p=>p.device===info.device)
    for(const [key,table] of [['edits','cards'],['sampleEdits','examples']]){
      for(const [id,patch] of Object.entries(snapshot[key])){
        const sent=own?.[table]?.[id]?.body
        if(!sent)continue
        for(const field of Object.keys(patch)){
          if(patch[field]===sent[field]&&live[key][id]?.[field]===patch[field]){
            delete live[key][id][field]
            if(field==='suspended'&&live.paused[id]===snapshot.paused[id])delete live.paused[id]
          }
        }
      }
    }
    for(const row of result.downloaded){
      if(!row?.path)continue
      const {id,slot,path}=row
      if(['word','voice','image'].includes(slot)){
        const edits=slot==='word'?live.edits:live.sampleEdits
        if(!Object.hasOwn(edits,id))Object.defineProperty(edits,id,{value:{},enumerable:true,writable:true,configurable:true})
        edits[id][slot==='word'?'word_audio':slot]=path
      }
    }
    if(!ctx.save())throw Error('Não foi possível salvar o download.')
    message=upload.length?'Envio concluído.':download.length?'Download concluído.':'Cartões e revisões sincronizados.'
    return result
  }catch(e){
    message=e.message||'Falha na sincronização.'
    ctx.notify(message)
  }finally{busy=false;code='';state();ctx.refresh()}
}

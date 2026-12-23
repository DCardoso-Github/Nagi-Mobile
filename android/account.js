import {collection,keyOf,synchronize} from './drive.js'
import {copyState,publishJournal} from './journalSync.js'
import {btn,icon,esc} from './ui.js'
const status=()=>JSON.parse(Nagi.driveStatus?.()||'{}')
const cache=()=> {
  const info=status()
  if(!info.provider)return []
  const saved=JSON.parse(Nagi.driveData?.()||'{}')
  return saved.device===info.device?saved.peers||[]:[]
}
let seq=0,busy=false,code='',message='',failed=false,percent=null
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
export const needsAttention=()=>failed&&!!account()
const size=n=>n<1048576?Math.ceil(n/1024)+' KB':(n/1048576).toLocaleString('pt-BR',{maximumFractionDigits:1})+' MB'
const notice=()=>{
  if(code)return '<b>'+esc(code)+'</b>'+btn('drive-verify','Autorizar na Microsoft','sub')
  if(!message)return ''
  const meter=busy?'<progress aria-label="Andamento da sincronização" max="100"'+(percent===null?'':' value="'+percent+'"')+'></progress>':''
  return '<div class="drive-notice '+(failed?'issue':busy?'active':'done')+'">'+icon(failed?'info':busy?'refresh':'check')+'<div>'+esc(message)+meter+'</div></div>'
}
const state=(text,value=null)=>{
  if(text!==undefined)message=text
  percent=value
  const note=document.querySelector('#drive-message')
  if(note)note.innerHTML=notice()
  for(const button of document.querySelectorAll('.sync-account [data-action^="drive-"]:not([data-action="drive-verify"])'))button.disabled=busy
}
window.driveCode=v=>{code=v;state()}
export function catalog(){
  try{return collection(cache())}catch{return []}
}
function items(cards,examples){
  const rows=[]
  function add(slot,w,path,kind=w.kind,title=w.title){
    if(path)rows.push({slot,id:w.id,kind,title,local:path})
  }
  const terms=new Map()
  for(const c of cards){terms.set(c.id,c.term);add('word',c,c.word_audio,'Pronúncia',c.term)}
  for(const e of examples)if(terms.has(e.card)){
    add('voice',e,e.voice,'Frase',terms.get(e.card));add('image',e,e.image,'Imagem',terms.get(e.card))
  }
  return rows
}
export function panel(){
  const {provider,last,ms}=status()
  let controls=''
  if(provider){
    const resources=catalog()
    controls='<h2>'+ (provider==='google'?'Google Drive':'OneDrive') +'</h2><small>'+(last?'Última sincronização · '+new Date(last).toLocaleString('pt-BR'):'Primeira sincronização pendente')+'</small>'+
      '<div role="status" id="drive-message">'+notice()+'</div>'+
      btn('drive-sync',icon('refresh')+' Sincronizar agora','primary')+
      btn('drive-out','Desconectar conta','link')+
      '<div class="sync-section">Recursos na nuvem</div>'+
      [['Dicionários',['dictionary']],['Banco de pronúncias',['bank']],['Áudios e imagens dos cartões',['word','voice','image']]].map(([name,slots])=>
        '<div class="sync-option row"><b>'+name+'</b><strong>'+resources.filter(r=>slots.includes(r.slot)).length+'</strong></div>'
      ).join('')+'<small>O envio e o download são automáticos. A primeira sincronização pode demorar conforme o tamanho dos arquivos.</small>'
  }else controls='<h2>Conectar uma conta</h2><p class="hint">Escolha a mesma conta usada no computador. No Google Drive, a Nagi acessa somente a própria pasta de dados.</p>'+
      '<div role="status" id="drive-message">'+notice()+'</div>'+
      btn('drive-google',icon('google')+' Google Drive','connect-brand')+btn('drive-ms',icon('sync')+' Microsoft OneDrive','connect-brand')+
      (ms===false?'<small>O login da Microsoft aguarda o registro do aplicativo.</small>':'')
  return '<div class="eyebrow">Nuvem</div>'+controls
}
export async function run(op,index,ctx){
  if(op==='drive-verify'){Nagi.verifyMicrosoft();return}
  if(busy)return ctx.notify('Uma sincronização já está em andamento.')
  const toast=document.querySelector('#toast')
  if(failed&&toast?.textContent===message)toast.hidden=true
  busy=true;failed=false
  state(op==='drive-google'?'Escolha a conta e autorize a Nagi no Google Drive.':op==='drive-out'?'Desconectando…':'Conectando…')
  ctx.pending()
  const {db}=ctx
  try{
    if(op==='drive-out'){await native('logout');message='Conta desconectada.';return}
    const login=op==='drive-google'||op==='drive-ms'
    const info=login?await native('login',{provider:op==='drive-ms'?'microsoft':'google'}):status()
    code=''
    if(!info.provider)return
    if(!login&&info.provider==='google'){
      state('Verificando o acesso ao Google Drive…')
      await native('begin',{interactive:op==='drive-sync'})
    }
    const before=cache(),snapshot=copyState(ctx.log)
    const media=items(ctx.cards,ctx.examples)
    const paths=new Map(media.map(a=>[keyOf(a),a.local]))
    const hidden=new Set(snapshot.hiddenDictionaries)
    let current=''
    const io=async(method,p)=>{
      if(method==='exchange')return publishJournal(p,snapshot,db,before)
      if(method==='sources'){
        const resources=await native('sources',{media})
        return resources.map(item=>item.slot==='dictionary'?{...item,enabled:!hidden.has(item.id)}:item)
      }
      if(method==='prepare')p.local=paths.get(p.key)
      const result=await native(method,p)
      if(method==='commit'){
        const flags=new Set(ctx.log.hiddenDictionaries)
        for(const {title,enabled} of p.states||[]){
          // A switch changed by the user during this sync has priority.
          if(flags.has(title)!==hidden.has(title))continue
          if(enabled)flags.delete(title)
          else flags.add(title)
        }
        ctx.log.hiddenDictionaries=[...flags]
        if(!ctx.save())throw Error('Não foi possível salvar as preferências dos dicionários.')
      }
      if(method==='finish'&&result?.path){
        const {id,slot,path}=result
        const edits=slot==='word'?ctx.log.edits:ctx.log.sampleEdits
        if(!Object.prototype.hasOwnProperty.call(edits,id))Object.defineProperty(edits,id,{value:{},enumerable:true,writable:true,configurable:true})
        edits[id][slot==='word'?'word_audio':slot]=path
        // Keep each successful download linked even when a later one is interrupted.
        if(!ctx.save())throw Error('Não foi possível salvar o anexo do cartão.')
      }
      return result
    }
    const result=await synchronize(io,info,{mobile:true},(name,n,total,direction)=>{
      const pct=Math.floor(n*100/total)
      state(direction+current+' · '+name+' · '+size(n)+' de '+size(total)+' · '+pct+'%',pct)
    },(name,index,count)=>{
      current=count?' '+index+' de '+count:''
      state(name+current)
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
    if(!ctx.save())throw Error('Não foi possível salvar a sincronização.')
    message='Cartões, revisões e progresso sincronizados. Dicionários, pronúncias e mídias em dia.'
    return result
  }catch(e){
    failed=true
    message=e.message||'Falha na sincronização.'
    if(!document.querySelector('#drive-message'))ctx.notify(message)
  }finally{busy=false;code='';state();ctx.refresh()}
}

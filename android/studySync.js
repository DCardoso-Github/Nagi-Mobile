// Replicate only study preferences. A clock belongs to one deck or the global schedule.
// An untouched client must never refresh a timestamp just because it came online.
const range=(x,a,b,d)=>Number.isInteger(x)&&x>=a&&x<=b?x:d
export const scheduleDefaults={four:false,retention:90,retry:1,maximum:36500,cooldown:30}
export function normalizeStudy(key,v){
  if(key!=='schedule'&&(!key.startsWith('deck/')||key.length>512||['__proto__','constructor','prototype'].includes(key.slice(5))))return
  if(key!=='schedule'&&v===null)return null
  if(!v||typeof v!=='object'||Array.isArray(v))return
  if(key==='schedule')return {four:v.four===true,retention:range(v.retention,75,98,90),retry:range(v.retry,1,1440,1),maximum:range(v.maximum,1,36500,36500),cooldown:range(v.cooldown,1,1440,30)}
  return {
    limit:range(v.limit,0,9999,0),newDaily:range(v.newDaily,0,9999,0),reviewDaily:range(v.reviewDaily,0,9999,0),
    order:['new','mix'].includes(v.order)?v.order:'due',
    newOrder:['recent','shuffle'].includes(v.newOrder)?v.newOrder:'old',
    reviewOrder:['weak','oldest'].includes(v.reviewOrder)?v.reviewOrder:'risk',
    autoplay:v.autoplay!==false,burySiblings:v.burySiblings===true,
    ...(typeof v.writing==='boolean'?{writing:v.writing}:{}),
    ...(['Frase','Palavra','Leitura'].includes(v.front)?{front:v.front}:{})
  }
}
export function mergeStudy(...sets){
  const out={}
  for(const set of sets)for(const [key,row] of Object.entries(set||{})){
    const value=normalizeStudy(key,row?.value)
    if(value===undefined || !Number.isSafeInteger(row.updated)||row.updated<0||row.updated>Date.now()+86400000)continue
    const old=out[key]
    if(!old||row.updated>old.updated||(row.updated===old.updated&&JSON.stringify(value)>JSON.stringify(old.value)))
      out[key]={value,updated:row.updated}
  }
  return out
}
export function decodeStudy(value){
  try{return typeof value==='string'?JSON.parse(value):value}catch{return undefined}
}

const ord=['Revisões primeiro','Novos primeiro','Alternar']
const pri=['Risco de esquecimento','Vencimento','Dificuldade']
const fresh=['Mais antigos','Mais recentes','Aleatório']
export function fromDeck(d){
  return {newMax:d.newDaily,reviewMax:d.reviewDaily,sessionMax:d.limit,order:ord[['due','new','mix'].indexOf(d.order)],
    newOrder:fresh[['old','recent','shuffle'].indexOf(d.newOrder)],priority:pri[['risk','oldest','weak'].indexOf(d.reviewOrder)],
    auto:d.autoplay,writing:d.writing===true,front:d.front||(d.writing?'Leitura':'Palavra'),hideRelated:d.burySiblings}
}
export function toDeck(p){
  return normalizeStudy('deck/',{newDaily:p.newMax,reviewDaily:p.reviewMax,limit:p.sessionMax,
    order:['due','new','mix'][ord.indexOf(p.order)],newOrder:['old','recent','shuffle'][fresh.indexOf(p.newOrder)],
    reviewOrder:['risk','oldest','weak'][pri.indexOf(p.priority)],autoplay:p.auto,writing:p.writing,
    front:p.front,burySiblings:p.hideRelated})
}
function toSchedule(p){
  return normalizeStudy('schedule',{...p,four:p.grades==='Quatro'})
}
export function recordStudy(log,name,reset=false){
  const key='deck/'+(name||'')
  log.study??={}
  const write=(k,v)=>{
    if(JSON.stringify(log.study[k]?.value)!==JSON.stringify(v))log.study[k]={value:v,updated:Math.max(Date.now(),(log.study[k]?.updated||0)+1)}
  }
  if(!name)write('schedule',toSchedule(log.prefs))
  write(key,name&&reset?null:toDeck(name?log.decks[name]:log.prefs))
}
export function restoreStudy(log,db,peers){
  const fallback={schedule:{value:toSchedule(log.prefs),updated:0},'deck/':{value:toDeck(log.prefs),updated:0}}
  for(const [name,v] of Object.entries(log.decks))if(Object.keys(v).length)fallback['deck/'+name]={value:toDeck({...log.prefs,...v}),updated:0}
  const stamp=Number.isSafeInteger(db.stamp)?db.stamp:1
  const imported={}
  for(const [name,v] of Object.entries(db.options||{}))imported['deck/'+name]={value:decodeStudy(v),updated:stamp}
  for(const row of db.settings||[]){
    if(row.key==='review.schedule')imported.schedule={value:decodeStudy(row.value),updated:stamp}
    if(row.key.startsWith('learn:deck:')&&row.key.length>11&&!Object.prototype.hasOwnProperty.call(log.decks,row.key.slice(11)))
      Object.defineProperty(log.decks,row.key.slice(11),{value:{},writable:true,enumerable:true,configurable:true})
  }
  log.study=mergeStudy(fallback,imported,...peers.map(p=>p.study),log.study)
  const {four,...schedule}=log.study.schedule.value
  Object.assign(log.prefs,schedule,{grades:four?'Quatro':'Dois'})
  for(const [key,row] of Object.entries(log.study)){
    if(key==='schedule')continue
    const name=key.slice(5)
    if(!name)Object.assign(log.prefs,fromDeck(row.value||normalizeStudy('deck/',{})))
    else if(row.value===null)delete log.decks[name]
    else log.decks[name]=fromDeck(row.value)
  }
}

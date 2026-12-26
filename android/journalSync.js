import {activity} from './activity.js'
import {mergeStudy} from './studySync.js'
import { changes } from './sync.js'

// Both snapshots are JSON records. Older Android WebViews lack structuredClone.
export const copyState=value=>typeof structuredClone==='function'?structuredClone(value):JSON.parse(JSON.stringify(value))

// A phone may have received a desktop export long before either device signs in.
// Include the export's study data on first publication, never its local file names.
function transferred(db){
  const byCard=rows=>new Map((rows||[]).map(r=>[r.card,r]))
  const tags=byCard(db.tags), formats=byCard(db.card_format), extras=byCard(db.card_extras)
  const contexts=new Map((db.anki_context||[]).map(row=>[row.example,row]))
  const suspended=new Set((db.settings||[]).filter(r=>r.key.startsWith('suspended:')).map(r=>r.key.slice(10)))
  const cards=(db.cards||[]).filter(c=>c.sense).map(c=>({
    ...c,labels:tags.get(c.id)?.labels, rich:formats.get(c.id)?.definition,richMemo:formats.get(c.id)?.memo,
    related:extras.get(c.id)?.related,memo:extras.get(c.id)?.memo,suspended:Number(suspended.has(c.id))
  }))
  const policies=new Map((db.review_policies||[]).map(p=>[p.review,p.policy]))
  const reviews=(db.reviews||[]).map(r=>({...r,policy:policies.get(r.id)||r.policy}))
  const result=changes({cards,examples:db.examples||[],reviews,review_examples:db.review_examples||[]},db.works)
  for(const e of result.examples){
    const ctx=contexts.get(e.id)
    if(ctx)for(const key of ['translation','prompt','focus','start'])e[key]=ctx[key]??null
  }
  return result
}

// Merge just fields actually edited on this device. Never send local paths or playback URLs.
export function publishJournal({previous,device,vault,peers=[]}, log,db,baseline){
  const doc=copyState(previous||{version:1,device,vault,cards:{},examples:{},reviews:[],works:[],attachments:[]})
  doc.study=mergeStudy(previous?.study,...peers.map(p=>p.study),log.study)
  const sources=[...db.works,...log.works,...log.library].filter(w=>!log.trash[w.id])
  const delta=changes(log,sources)
  const existing=transferred(db)
  const history=activity(db,log,previous?[previous]:[])
  doc.works=history.works
  doc.sessions=history.sessions
  const ids=new Set(doc.reviews.map(r=>r.id))
  for(const r of [...delta.reviews,...existing.reviews])if(!ids.has(r.id)){
    doc.reviews.push(r)
    ids.add(r.id)
  }
  for(const type of ['cards','examples']){
    const edits=type==='cards'?log.edits:log.sampleEdits
    const allowed=type==='cards'?['term','reading','deck','definition','kind','source','labels','rich','suspended','exampleOrder']:['sentence','target','offset16']
    const old=new Map(),known=new Map()
    for(const peer of peers)for(const [id,row] of Object.entries(peer[type]||{})){
      const here=known.get(id)
      if(!here||Object.entries(here.clock).every(([k,n])=>row.clock[k]>=n))known.set(id,row)
    }
    for(const peer of baseline)for(const [id,row] of Object.entries(peer[type]||{})){
      const here=old.get(id)
      if(!here||Object.entries(here.clock).every(([k,n])=>row.clock[k]>=n))old.set(id,row)
    }
    const update=(id,body,base)=>{
      const clock={...base?.clock}
      clock[device]=Math.max(clock[device]||0,doc[type][id]?.clock?.[device]||0)+1
      doc[type][id]={body,clock}
    }
    for(const row of [...delta[type],...existing[type]]){
      if(!Object.prototype.hasOwnProperty.call(doc[type],row.id)&&!old.has(row.id)&&!known.has(row.id)&&!log.trash[row.card||row.id])update(row.id,row)
    }
    for(const [id,patch] of Object.entries(edits)){
      const base=old.get(id)||doc[type][id]||known.get(id)
      if(!base||log.trash[id]||!patch)continue
      const body={...base.body}
      for(const field of allowed)if(Object.prototype.hasOwnProperty.call(patch,field))body[field]=patch[field]
      if(JSON.stringify(body)!==JSON.stringify(base.body)&&JSON.stringify(body)!==JSON.stringify(doc[type][id]?.body))update(id,body,base)
    }
  }
  return doc
}

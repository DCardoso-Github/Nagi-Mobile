// Works are portable records. File paths, OCR pages and subtitle text stay on the LAN.
const time=n=>Number.isSafeInteger(n)&&n>=0&&n<=Date.now()+86400000?n:0
const number=n=>Number.isFinite(n)&&n>=0?n:0
const string=x=>typeof x==='string'?x:''
const safe=x=>typeof x==='string'&&x.length>0&&x.length<=512&&!['__proto__','constructor','prototype'].includes(x)

export function activity(db,log,peers){
  const works=new Map(),sessions=new Map()
  function update(w){
    if(!safe(w?.id)||!string(w.title)||!string(w.kind)||log.trash[w.id])return
    const {id,title,kind}=w, old=works.get(id)
    const changed=time(w.changed)
    if(!old||changed>old.changed||changed===old.changed&&number(w.position)>old.position)
      works.set(id,{...old,id,title,kind,changed,progress:string(w.progress),position:number(w.position),status:string(w.status)||'Em andamento'})
    const current=works.get(id)
    if(Array.isArray(w.marks)&&time(w.marksAt)>time(current.marksAt)){
      current.marks=w.marks.filter(m=>typeof m?.label==='string'&&Number.isFinite(m.pos)).map(({pos,label})=>({pos,label}))
      current.marksAt=w.marksAt
    }
    if(w.details&&time(w.detailsAt)>time(current.detailsAt)){
      current.detailsAt=w.detailsAt
      current.details=w.details
    }
  }
  for(const w of [...(db.works||[]),...log.library,...log.works])update(w)
  for(const p of peers)for(const w of p.works||[])update(w)
  for(const [id,marks] of Object.entries(log.marks||{})){
    const w=works.get(id)
    if(w&&Array.isArray(marks))update({...w,marks:marks.map(m=>({pos:m.position,label:m.label})),marksAt:log.markedAt?.[id]||1})
  }
  function consume(rows,metrics){
    const byId=new Map((metrics||[]).map(m=>[m.session,m]))
    for(const s of rows||[]){
      if(!safe(s?.id)||!works.has(s.work)||!time(s.stamp))continue
      const {id,work,stamp}=s, prev=sessions.get(id)
      if(prev&&(prev.stamp>stamp||prev.stamp===stamp&&prev.seconds>=number(s.seconds)))continue
      const m=byId.get(id)||s
      sessions.set(id,{id,work,stamp,seconds:number(s.seconds),note:string(s.note),manual:Number(s.manual===1),
        chars:number(m.chars),pages:number(m.pages),listening:number(m.listening)})
    }
  }
  consume(db.sessions,db.session_metrics)
  consume(log.sessions,log.session_metrics)
  for(const p of peers)consume(p.sessions)
  return {works:[...works.values()],sessions:[...sessions.values()]}
}

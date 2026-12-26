// Only the Android journal is published. Private paths and media are not part of the manifest.
export function changes(log, works) {
  const wanted = new Set(log.examples.map((e) => e.work))
  const examples = new Map(log.review_examples.map((e) => [e.review, e.example]))
  return {
    works: [
      ...new Map(
        works.filter((w) => wanted.has(w.id)).map(({ id, title, kind }) => [id, { id, title, kind }]),
      ).values(),
    ],
    cards: log.cards.map(
      ({ id, sense, term, reading, definition, source, created, deck, mastery, kind, labels, rich, suspended, memo, related, richMemo, exampleOrder }) => ({
        id,
        sense,
        term,
        reading,
        definition,
        source,
        created,
        deck,
        mastery,
        kind,
        labels: labels||'',
        related: related||'',
        memo: memo||'',
        rich: rich||'',
        richMemo: richMemo||'',
        suspended: suspended===1?1:0,
        ...(typeof exampleOrder==='string'?{exampleOrder}:{}),
      }),
    ),
    examples: log.examples.map(({ id, card, work, sentence, target, offset16, pos, created }) => ({
      id,
      card,
      work,
      sentence,
      target,
      offset16,
      pos,
      created,
      translation: null,
      prompt: null,
      focus: null,
      start: null,
    })),
    reviews: log.reviews.map(({ id, card, stamp, grade, duration, interval,due,stability,difficulty,fast,newCard,policy }) => ({
      id,
      card,
      stamp,
      grade,
      duration,interval,due,stability,difficulty,fast,newCard,policy,
      example: examples.get(id) || null,
    })),
  }
}

function versions(peers, table) {
  const result = new Map()
  for (const doc of peers) {
    for (const [id, row] of Object.entries(doc[table] || {})) {
      if (row?.body?.id !== id || !row.clock || !Object.keys(row.clock).length) continue
      const prev = result.get(id)
      // Concurrent edits are resolved on the desktop. Keep a consistent order until then.
      if (!prev || Object.entries(prev.clock).every(([key, n]) => row.clock[key] >= n)) result.set(id, row)
    }
  }
  return result.values()
}

export function combine(db, log, peers) {
  const cards = new Map([...db.cards, ...log.cards].map((c) => [c.id, { ...c }]))
  const examples = new Map([...db.examples, ...log.examples].map((e) => [e.id, { ...e }]))
  for(const row of db.tags||[])if(cards.has(row.card))cards.get(row.card).labels=row.labels
  for(const row of db.card_format||[])if(cards.has(row.card))cards.get(row.card).rich=row.definition
  const suspended = new Set(
    (db.settings || []).filter((s) => s.key.startsWith('suspended:')).map((s) => s.key.slice(10)),
  )
  for (const { body } of versions(peers, 'cards')) {
    const { id, term, reading, definition, deck, source, kind } = body
    if (
      ![term, reading, definition, deck, source, kind].every((s) => typeof s === 'string') ||
      !deck ||
      !term
    )
      continue
    const row = cards.get(id) || { id, due: 0, reps: 0 }
    const extras={}
    for(const key of ['labels','rich','related','memo','richMemo','mastery','sense','exampleOrder'])if(typeof body[key]==='string')extras[key]=body[key]
    if(Number.isSafeInteger(body.created))extras.created=body.created
    cards.set(id, { ...row, ...extras, term, reading, definition, deck, source, kind })
    if (body.suspended === 1) suspended.add(id)
    else suspended.delete(id)
  }
  for (const { body } of versions(peers, 'examples')) {
    const { id, card, sentence, target, offset16, work, pos } = body
    if (
      !cards.has(card) ||
      typeof sentence !== 'string' ||
      typeof target !== 'string' ||
      !Number.isInteger(offset16)
    )
      continue
    examples.set(id, { ...examples.get(id), id, card, sentence, target, offset16, work, pos })
  }
  // Merge answers by immutable event id, not device order. Use the exact
  // timestamp and then the id as in SQLite ORDER BY stamp,id on Windows.
  const events=new Map(), baseIds=new Set(), baseLast=new Map(), added=new Map()
  const now=Date.now()
  const later=(a,b)=>!b || a.stamp>b.stamp || (a.stamp===b.stamp && a.id>b.id)
  function vote(r,base=false) {
    if (!cards.has(r?.card) || !Number.isSafeInteger(r.stamp) || r.stamp<0 ||
        r.stamp>now+86400000 || ![1,2,3,4].includes(r.grade)) return
    const id=r.id || ('legacy:'+r.card+':'+r.stamp+':'+r.grade)
    const validDue=Number.isSafeInteger(r.due) && r.due>r.stamp && r.due-r.stamp<=36500*86400000
    const due=validDue ? r.due : r.stamp+[0,60000,86400000,172800000,345600000][r.grade]
    const value={...r,id,due}
    if(base) {
      baseIds.add(id)
      if(later(value,baseLast.get(r.card)))baseLast.set(r.card,value)
    }
    const prior=events.get(id)
    if(prior && (prior.card!==r.card || prior.stamp!==r.stamp || prior.grade!==r.grade))return
    const versioned=validDue && ['windows-fsrs7-v1','android-fsrs6-v1'].includes(r.policy)
    if(!prior || (versioned && (!prior.policy || prior.policy==='legacy-v1')) ||
        (!prior.stability && validDue && r.stability>0))
      events.set(id,{...value,example:value.example||prior?.example})
    else if(!prior.example && value.example)prior.example=value.example
  }
  const policies=new Map((db.review_policies||[]).map(p=>[p.review,p.policy]))
  for (const r of db.reviews||[]) vote({...r,policy:policies.get(r.id)||r.policy},true)
  for (const r of log.reviews) vote(r)
  for (const doc of peers) for (const r of doc.reviews || []) vote(r)
  const last=new Map()
  for(const r of events.values()){
    const card=cards.get(r.card)
    if(!baseIds.has(r.id) && (baseLast.has(r.card) || r.stamp>(card.last_review||0)))
      added.set(r.card,(added.get(r.card)||0)+1)
    if(later(r,last.get(r.card)))last.set(r.card,r)
  }
  for (const [id, r] of last) {
    const card = cards.get(id)
    card.reps=(card.reps||0)+(added.get(id)||0)
    if(r.stamp<(card.last_review||0) || (r.stamp===card.last_review && !baseLast.has(id))) continue
    card.due=r.due
    card.last_review=r.stamp
    card.policy=r.policy||'legacy-v1'
    if (Number.isFinite(r.stability) && r.stability>0 && r.stability<=1e7 &&
        Number.isFinite(r.difficulty) && r.difficulty>=1 && r.difficulty<=10.01) {
      card.fast=Number.isFinite(r.fast)?r.fast:0
      card.stability=r.stability
      card.difficulty=r.difficulty
    }
  }
  return {cards:[...cards.values()],examples:[...examples.values()],suspended,reviews:[...events.values()]}
}

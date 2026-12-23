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
      ({ id, sense, term, reading, definition, source, created, deck, mastery, kind, labels, rich, suspended, memo, related, richMemo }) => ({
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
    reviews: log.reviews.map(({ id, card, stamp, grade, duration, interval,due,stability,difficulty,fast,newCard }) => ({
      id,
      card,
      stamp,
      grade,
      duration,interval,due,stability,difficulty,fast,newCard,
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
  const last = new Map(),
    votes = new Map()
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
    for(const key of ['labels','rich','related','memo','richMemo','mastery','sense'])if(typeof body[key]==='string')extras[key]=body[key]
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
  function vote(r, local) {
    if (
      !cards.has(r?.card) ||
      !Number.isSafeInteger(r.stamp) ||
      r.stamp > Date.now() + 86400000 ||
      ![1, 2, 3, 4].includes(r.grade)
    )
      return
    if (r.stamp > (cards.get(r.card).last_review || 0)) {
      if (!votes.has(r.card)) votes.set(r.card, new Set())
      votes.get(r.card).add(r.id)
    }
    const prev = last.get(r.card)
    if (prev && prev.stamp > r.stamp) return
    // The full desktop scheduler will replay the original events on the next transfer.
    const due = Number.isSafeInteger(r.due)&&r.due>=r.stamp ? r.due : r.stamp + [0, 60000, 86400000, 172800000, 345600000][r.grade]
    last.set(r.card, { stamp: r.stamp, due, fast:r.fast, stability: r.stability, difficulty: r.difficulty })
  }
  for (const doc of peers) for (const r of doc.reviews || []) vote(r, false)
  for (const r of log.reviews) vote(r, true)
  for (const [id, r] of last) {
    const card = cards.get(id)
    if (r.stamp > (card.last_review || 0)) {
      card.due = r.due
      card.reps = (card.reps || 0) + votes.get(id).size
      card.last_review = r.stamp
      if (r.stability > 0 && r.difficulty > 0) {
        if(Number.isFinite(r.fast))card.fast=r.fast
        card.stability = r.stability
        card.difficulty = r.difficulty
      }
    }
  }
  return { cards: [...cards.values()], examples: [...examples.values()], suspended }
}

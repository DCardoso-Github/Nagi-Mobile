const variants = [
  [
    /(?:てしま(?:った|って|います|いました|う|おう)|でしま(?:った|って|う)|ちゃ(?:う|った|って|います)|じゃ(?:う|った|って))/gu,
    'てしまう',
  ],
  [/(?:て|で)も(?:いい|良い)/gu, 'てもいい'],
  [/(?:て|で)(?:いる|いた|います|いました)/gu, 'ている'],
  [/(?:なくちゃ|なきゃ|なければ)(?:いけない|ならない)/gu, 'なければならない'],
  [/(?:ちゃ|じゃ)(?:だめ|いけない)|(?:て|で)はいけない/gu, 'てはいけない'],
  [/ことにし(?:ました|ます|た|よう)/gu, 'ことにする'],
  [/ようにな(?:った|って|りました|ります)/gu, 'ようになる'],
  [/しか(?!し)[^。！？!?\n]{1,18}?(?:ない|なかった|ません(?:でした)?)/gu, 'しか〜ない'],
]
function grammarIndex(patterns) {
  const known = new Set(patterns.map((x) => x.term))
  const buckets = new Map()
  for (const term of known) {
    const key = term.slice(0, 2)
    const group = buckets.get(key) || []
    group.push(term)
    buckets.set(key, group)
  }
  return (s) => {
    const out = []
    for (const [re, term] of variants)
      if (known.has(term))
        for (const m of s.matchAll(re)) out.push({ term, surface: m[0], at: m.index })
    for (let i = 0; i < s.length - 1; i++) {
      for (const term of buckets.get(s.slice(i, i + 2)) || []) {
        if (s.startsWith(term, i) && !out.some((h) => h.at === i && h.term === term))
          out.push({ term, surface: term, at: i })
      }
    }
    return out.sort((a, b) => b.surface.length - a.surface.length || a.at - b.at)
  }
}

// Display evidence from a card, without granting mastery just for exposure.
export function grammarExamples(items, examples, cards) {
  const aliases=new Map(), found=new Map()
  for (const item of items) {
    for (const part of item.term.split(/[/／]/u)) {
      const term=part.trim().replace(/^[〜～~…]+/u,'').replace(/[～~…]/gu,'〜')
      if (term.length<2) continue
      if (!aliases.has(term)) aliases.set(term,new Set())
      aliases.get(term).add(item.id)
    }
  }
  const scan=grammarIndex([...aliases.keys()].map(term=>({term})))
  const active=new Set(cards.map(c=>c.id))
  for (const ex of examples) {
    if (!ex.sentence || !active.has(ex.card)) continue
    for (const hit of scan(ex.sentence)) {
      for (const id of aliases.get(hit.term)) {
        if (!found.has(id)) found.set(id,[])
        const rows=found.get(id)
        if (rows.length<3 && !rows.some(p=>p.body===ex.sentence))
          rows.push({...hit,body:ex.sentence})
      }
    }
  }
  return found
}

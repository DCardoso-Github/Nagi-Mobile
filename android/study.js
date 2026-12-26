import { fsrs, createEmptyCard } from 'ts-fsrs'
import lessons from './lessons.txt'
import grammar from './grammarCards.txt'

export const defaults = {
  theme: 'Sistema',
  font: 'Sem serifa',
  size: 22,
  line: 1.85,
  vertical: false,
  paper: 'Aplicativo',
  goal: 30,
  level: 'N5',
  newMax: 0,
  reviewMax: 0,
  sessionMax: 0,
  order: 'Revisões primeiro',
  front: 'Frase',
  auto: true,
  grades: 'Dois',
  retry: 1, maximum: 36500, cooldown: 30,
  retention: 90,
  tts: true,
  rate: 1,
  speed: 1,
  pause: false,
  repeat: false,
  delay: 0,
  enhanceVoice: false,
  rtl: true,
  contrast: 100,
  zoom: 100,
  bright: 100,
  volume: 100,
  compact: false,
  defaultDeck: 'Imersão',
  hideRelated: false,
  newOrder: 'Mais antigos',
  writing: false,
  fit: 'Página inteira',
  gray: false,
  invert: false,
  spread: false,
  gap: 6,
  tap: true,
  priority: 'Risco de esquecimento',
  dictSize: 17,
  subtitleSize: 23,
  normalize: true,
  furigana: true,
}
const lines = (s) =>
  s
    .trim()
    .split(/\r?\n/)
    .map((l) => l.split('|'))
const parse = ([level, term, k, definition, example, id]) => ({
  id,
  level,
  term,
  reading: k === '*' ? term : k,
  definition,
  example,
  kind: k === '*' ? 'grammar' : 'term',
  source: 'Nagi · ' + level,
})
const entries = new Map(lines(lessons).map((line) => [line[5], parse(line)]))
for (const [id, level, term, meaning, example] of lines(grammar))
  entries.set(id, parse([level, term, '*', meaning, example, id]))
export const syllabus = [...entries.values()]
export const day = (stamp) => new Date(stamp).toDateString()
export function daily(all, now = Date.now()) {
  const week = Array.from({ length: 7 }, (_, i) => {
    const d = new Date(now)
    d.setDate(d.getDate() - 6 + i)
    return { key: day(d), label: 'DSTQQSS'[d.getDay()], seconds: 0, reviews: 0, correct: 0 }
  })
  const active = new Set()
  for (const [key, items] of Object.entries(all))
    for (const row of items) {
      const date = day(row.stamp)
      if (key === 'sessions' && !row.seconds) continue
      active.add(date)
      const d = week.find((x) => x.key === date)
      if (!d) continue
      if (key === 'sessions') d.seconds += Number(row.seconds) || 0
      else {
        d.reviews++
        if (row.grade > 1) d.correct++
      }
    }
  const date = new Date(now)
  let streak = 0
  if (!active.has(day(date))) date.setDate(date.getDate() - 1)
  while (active.has(day(date))) {
    streak++
    date.setDate(date.getDate() - 1)
  }
  return { week, streak, today: week[6] }
}
export function preferences(log, name) {
  const result = { ...log.prefs }
  if (!name) return result
  const parts = name.split('::')
  for (let i = 1; i <= parts.length; i++) Object.assign(result, log.decks[parts.slice(0, i).join('::')])
  return result
}
export function groups(cards, disabled, log, reviews, now = Date.now()) {
  const decks = new Map()
  function get(name) {
    if (!decks.has(name))
      decks.set(name, { total: 0, queue: [], prefs: preferences(log, name), studied: 0, fresh: 0 })
    return decks.get(name)
  }
  for (const d of Object.keys(log.decks)) get(d)
  const today = day(now),
    first = new Map(),
    seen = new Set(),
    used = new Set()
  for (const r of reviews) {
    if (day(r.stamp) !== today) continue
    const old = first.get(r.card)
    if (!old || r.stamp < old.stamp) first.set(r.card, r)
  }
  for (const c of cards) {
    const g = get(c.deck)
    g.total++
    if (first.has(c.id)) {
      const r = first.get(c.id)
      if (r.newCard ?? c.reps === 1) g.fresh++
      else g.studied++
      seen.add(c.term + '|' + c.reading)
    }
    if ((c.due || 0) <= now && !disabled.has(c.id)) g.queue.push(c)
  }
  for (const g of decks.values()) {
    const p = g.prefs
    let fresh = g.fresh,
      old = g.studied
    used.clear()
    const shuffled = new Map()
    if (p.newOrder === 'Aleatório') for (const c of g.queue) shuffled.set(c.id, Math.random())
    g.queue.sort((a, b) => {
      if (!!a.reps !== !!b.reps) return (p.order === 'Novos primeiro' ? 1 : -1) * (a.reps ? 1 : -1)
      if (!a.reps && p.newOrder === 'Aleatório') return shuffled.get(a.id) - shuffled.get(b.id)
      if (!a.reps) return (p.newOrder === 'Mais recentes' ? -1 : 1) * ((a.created || 0) - (b.created || 0))
      if (p.priority === 'Risco de esquecimento') {
        const risk = (c) => (now - (c.last_review || 0)) / Math.max(0.01, c.stability || 1)
        return risk(b) - risk(a)
      }
      if (p.priority === 'Dificuldade') return (b.difficulty || 0) - (a.difficulty || 0)
      return a.due - b.due
    })
    if (p.order === 'Alternar') {
      const due = g.queue.filter((c) => c.reps),
        fresh = g.queue.filter((c) => !c.reps)
      g.queue = []
      for (let i = 0; i < Math.max(due.length, fresh.length); i++) {
        if (due[i]) g.queue.push(due[i])
        if (fresh[i]) g.queue.push(fresh[i])
      }
    }
    g.queue = g.queue
      .filter((c) => {
        const id = c.term + '|' + c.reading
        if (p.hideRelated && (used.has(id) || (seen.has(id) && !first.has(c.id)))) return false
        if (!first.has(c.id)) {
          if (!c.reps && p.newMax && fresh >= p.newMax) return false
          if (c.reps && p.reviewMax && old >= p.reviewMax) return false
          if (c.reps) old++
          else fresh++
        }
        used.add(id)
        return true
      })
      .slice(0, p.sessionMax || undefined)
  }
  return [...decks].sort(([a], [b]) => a.localeCompare(b))
}
export function schedule(c, prev, p, grade, now) {
  const fs = fsrs({ request_retention: p.retention / 100, enable_fuzz: false, maximum_interval: p.maximum, enable_short_term: false })
  let state = createEmptyCard(new Date(now))
  if (prev && (+new Date(prev.last_review) > (c.last_review || 0) ||
      (+new Date(prev.last_review)===c.last_review && +new Date(prev.due)===c.due &&
        prev.stability===c.stability && prev.difficulty===c.difficulty))) state = prev
  else if (c.last_review && c.stability > 0 && c.difficulty > 0) {
    Object.assign(state, {
      last_review: new Date(c.last_review),
      state: 2,
      due: new Date(c.due || now),
      stability: c.stability,
      difficulty: c.difficulty,
      reps: c.reps || 1,
      scheduled_days: Math.max(0, Math.round((c.due - c.last_review) / 86400000)),
    })
  }
  const next=fs.next(state, new Date(now), grade).card
  if(grade===1){next.scheduled_days=0;next.due=new Date(now+p.retry*60000)}
  return next
}

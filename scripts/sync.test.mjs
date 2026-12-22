import assert from 'node:assert/strict'
import { test } from 'node:test'
import { changes, combine } from '../android/sync.js'

const blank = () => ({works:[], cards:[], examples:[], reviews:[], review_examples:[]})
const one = { id:'c', deck:'A', term:'本', reading:'ほん', definition:'livro', kind:'term', source:'A', suspended:0 }
const version = (body,clock) => ({body,clock})
const peer = (body,clock) => ({ cards:{c:version(body,clock)} })

test('An empty installation has no cards, examples or titles added for it', () => {
  const result = combine(blank(),blank(),[])
  assert.deepEqual(result, {cards:[], examples:[], suspended:new Set()})
  assert.deepEqual(changes(blank(),[]), {works:[], cards:[], examples:[], reviews:[]})
})
test('Publish only referenced titles and card data, without file paths or media', () => {
  const log = blank()
  log.cards.push({...one,word_audio:'private.mp3'})
  log.examples.push({id:'e',card:'c',work:'w',sentence:'本',target:'本',offset16:0,pos:0,image:'private.jpg'})
  log.reviews.push({id:'r',card:'c',stamp:100,grade:3,duration:250})
  log.review_examples.push({review:'r',example:'e'})
  const doc = changes(log,[{id:'w',title:'A',kind:'Novel',path:'private.epub'},{id:'unused'}])
  assert.deepEqual(doc.works,[{id:'w',title:'A',kind:'Novel'}])
  assert.equal(doc.reviews[0].example,'e')
  assert.equal(JSON.stringify(doc).includes('private'),false)
})
test('Newer desktop revisions win in either order without dropping local recordings', () => {
  const old = peer(one,{d:1})
  const recent = peer({...one,definition:'revisto',suspended:1},{d:2})
  const db = blank()
  db.cards.push({...one,word_audio:'media/a.mp3'})
  for (const peers of [[old,recent],[recent,old],[recent,recent]]) {
    const result = combine(db,blank(),peers)
    assert.equal(result.cards.length,1)
    assert.equal(result.cards[0].definition,'revisto')
    assert.equal(result.cards[0].word_audio,'media/a.mp3')
    assert.ok(result.suspended.has('c'))
  }
  assert.equal(db.cards[0].definition,one.definition)
})
test('Only later votes change the due date, malformed and unreferenced rows are ignored', () => {
  const db = blank()
  db.cards.push({...one,due:150,last_review:100})
  const log = blank()
  const doc = { examples:{e:version({id:'e',card:'other'}, {m:1})},
    reviews:[{card:'c',grade:1,stamp:99},{card:'c',grade:9,stamp:400}] }
  assert.equal(combine(db,log,[doc]).cards[0].due,150)
  doc.reviews.push({card:'c',grade:3,stamp:101})
  assert.equal(combine(db,log,[doc]).cards[0].due,101+172800000)
  log.reviews.push({card:'c',grade:1,stamp:105,due:60105})
  const result = combine(db,log,[doc])
  assert.equal(result.cards[0].due,60105)
  assert.equal(result.examples.length,0)
})

// Render the actual signed APK assets. Mock only Android's WebView bridge and media responses.
import assert from 'node:assert/strict'
import { readFileSync, mkdirSync } from 'node:fs'
import { unzipSync } from 'fflate'
import { chromium, expect } from '@playwright/test'
const version = JSON.parse(readFileSync('package.json')).version
const apk = unzipSync(readFileSync('release/Nagi-Android-' + version + '.apk'))
const collection = {
  format: 'nagi/1',
  cards: [
    {
      id: 'c1',
      term: '星',
      reading: 'ほし',
      definition: 'estrela',
      deck: 'Nagi · Vocabulário::N5',
      due: 0,
      kind: 'term',
    },
  ],
  examples: [{ id: 'e1', card: 'c1', sentence: '星が見える。', target: '星', offset16: 0, work: 'w1' }],
  works: [
    {
      id: 'w1',
      title: '海の音 第1巻',
      kind: 'Novel',
      path: 'media/0.txt',
      position: 0,
      changed: 0,
      status: 'Em andamento',
    },
  ],
}
const browser = await chromium.launch({ channel: 'msedge', headless: true })
mkdirSync('.test-output', { recursive: true })
try {
  for (const [width, height] of [
    [390, 844],
    [1024, 768],
  ]) {
    const p = await browser.newPage({ viewport: { width, height }, isMobile: true, hasTouch: true })
    const errors = []
    let connectedCollection = false
    p.on('pageerror', (e) => errors.push(e.message))
    await p.route('https://nagi.invalid/**', (r) => {
      const key = new URL(r.request().url()).pathname.slice(1)
      const body =
        key === 'nagi.json'
          ? JSON.stringify(connectedCollection ? collection : {})
          : key === 'media/0.txt'
            ? '青い海です。\n次の行。'
            : apk['assets/' + key]
      if (!body) return r.abort()
      const type = {
        js: 'text/javascript',
        html: 'text/html',
        json: 'application/json',
        png: 'image/png',
        css: 'text/css',
        txt: 'text/plain',
      }[key.split('.').pop()]
      return r.fulfill({
        contentType: type + ';charset=utf-8',
        body: typeof body === 'string' ? body : Buffer.from(body),
      })
    })
    await p.addInitScript(() => {
      window.Nagi = {
        journal: () => localStorage.getItem('journal') || '{}',
        store: (s) => {
          localStorage.setItem('journal', s)
          return true
        },
        hasDictionary: () => true,
        search: (q) =>
          JSON.stringify(
            q.startsWith('海')
              ? [{ term: '海', reading: 'うみ', definition: 'mar', source: 'Teste', target: '海' }]
              : [],
          ),
        connect: (code, delta) => {
          window.sent = { code, delta: JSON.parse(delta) }
        },
      }
    })
    const shot = async (name) => {
      assert.ok(
        await p.evaluate(() => document.documentElement.scrollWidth <= innerWidth),
        name + ' horizontal overflow',
      )
      await p.screenshot({ path: '.test-output/android-' + name + '-' + width + '.png' })
    }
    const click = (a, root = '#app') =>
      p
        .locator(root + ' [data-action="' + a + '"]')
        .first()
        .tap({ timeout: 4500 })
    await p.goto('https://nagi.invalid/index.html')
    await expect(p.locator('#app')).toContainText('0 cartões · 0 obras')
    await click('library', '#nav')
    await expect(p.locator('.work')).toHaveCount(0)
    await click('review', '#nav')
    await expect(p.locator('.deck')).toHaveCount(0)
    connectedCollection = true
    await p.reload()
    await expect(p.locator('.deck')).toBeVisible()
    await shot('decks')
    await click('begin')
    await click('answer')
    await expect(p.locator('#app')).toContainText('estrela')
    await shot('review')
    await click('good')
    await click('library', '#nav')
    await click('read')
    await expect(p.locator('#text')).toHaveText('青い海です。')
    await p.waitForTimeout(1200)
    await shot('reader')
    await click('mine')
    await p.locator('#q').fill('海')
    await click('find', '#popup')
    await expect(p.locator('#term')).toHaveValue('海')
    await shot('entry')
    await click('save', '#popup')
    await click('library')
    await click('sync', '#nav')
    await shot('sync')
    const key = '192.168.1.1:50001 1234567812345678-1234567890'
    await p.fill('#code', key)
    await click('connect')
    const sent = await p.evaluate(() => window.sent)
    assert.equal(sent.code, key)
    const d = sent.delta
    assert.equal(d.cards[0].term, '海')
    assert.equal(d.examples[0].offset16, 2)
    assert.equal(d.reviews[0].card, 'c1')
    assert.equal(d.review_examples[0].example, 'e1')
    assert.ok(d.sessions[0].seconds >= 1)
    assert.equal(d.session_metrics[0].chars, 6)
    assert.equal(d.works[0].path, '')
    await p.reload()
    await expect(p.locator('.deck')).toHaveCount(2)
    await expect(p.locator('#pending')).toContainText('pendente')
    assert.deepEqual(errors, [])
    console.log(width, 'OK · revisão, leitura, consulta, criação, envio, persistência')
    await p.close()
  }
} finally {
  await browser.close()
}

// Run from the repository root with Node.js 20 or later.
// npm install --no-save --package-lock=false playwright@1.56.1
// npx playwright install chromium
// node --test tests/regression.cjs
const { test } = require('node:test')
const { chromium } = require('playwright')
const assert = require('node:assert/strict')
const { readFileSync } = require('node:fs')
const { join } = require('node:path')
test('랙 확인, 차수 이동, 시트 복사와 조회 제외', async (t) => {
  const b = await chromium.launch({
    executablePath: process.env.CHROMIUM_PATH || undefined,
  })
  t.after(() => b.close())

  const p = await b.newPage({
    serviceWorkers: 'block',
    permissions: ['clipboard-read', 'clipboard-write'],
    viewport: { width: 1366, height: 768 },
  })
  p.setDefaultTimeout(10000)
  const click = (s) => p.click('#' + s),
    text = (s) => p.innerText('#' + s),
    val = (s) => p.inputValue('#' + s),
    clip = () =>
      p
        .evaluate(() => navigator.clipboard.readText())
        .then((s) => s.replaceAll('\r', ''))
  const paste = async (raw) => {
    await p.evaluate((t) => navigator.clipboard.writeText(t), raw)
    await click('paste')
    await p.keyboard.press('Control+v')
  }
  const errors = []
  p.on('pageerror', (e) => errors.push(e))
  // Serve only this checkout's HTML in an isolated browser context.
  const origin = 'http://localhost/'
  const html = readFileSync(join(__dirname, '..', 'index.html'), 'utf8')
  await p.route('**/*', (route) => {
    const url = new URL(route.request().url())
    if (
      url.origin === 'http://localhost' &&
      ['/', '/index.html'].includes(url.pathname)
    )
      return route.fulfill({
        contentType: 'text/html; charset=utf-8',
        body: html,
      })
    return route.abort()
  })
  await p.goto(origin)
  await p.fill('#worker', 'TEST01')
  await p.fill('#station', '12')
  await p.fill('#scan', 'IPR-001')
  await p.fill('#boxQty', '7')
  await paste(
    'A1024F02\t8800100200381\t420\nA1024B14\t8800100200381\t6\nA1506F2A\t8800100200381\t4\nB9000F01\t8800100200381\t9',
  )
  await paste(
    'A1024F02\t8800100200381\t420\nA1024B14\t8800100200381\t6\nA1506F2A\t8800100200381\t4',
  )
  assert.match(await text('msg'), /이미/)
  await p.fill('#scan', 'IPR-002')
  await paste(
    'A3021B11\t0012345678901\t0\nA5080F06\t0012345678901\t5\nA6001F03\t0012345678901\t10',
  )
  assert.equal(await p.locator('#queueRows tr').count(), 2)
  await p.reload()
  await click('begin')
  assert.match(await text('products'), /7개/)
  await p.click('.pickRack')
  await p.click('.selected .suffix')
  assert.equal(await clip(), '8800100200381')
  // Clicking immediately after typing must commit the value, not undo it.
  await p.fill('#edit0', '420')
  await click('ok0')
  await click('reportTop')
  assert.equal(await val('edit0'), '420')
  assert.equal(
    (await clip()).split('\n')[0],
    'TEST01\tA1024F02\t8800100200381\t420\t420\tO\tIPR-001',
  )
  await click('ok0')
  assert.equal(await val('edit0'), '')
  await click('ok0')
  await p.fill('#edit1', '5')
  await click('ok1')
  assert.equal(await val('edit1'), '5')
  // Cancel and confirm manual navigation before completing the batch.
  await p.selectOption('#batch', '1')
  assert.match(await text('confirmTitle'), /미확인 2건/)
  await click('confirmCancel')
  assert.equal(await val('batch'), '0')
  assert.equal(await val('edit1'), '5')
  await p.selectOption('#batch', '1')
  await click('confirmYes')
  assert.equal(await val('batch'), '1')
  await click('prev')
  assert(await p.isVisible('#confirmAction'))
  await p.keyboard.press('Escape')
  assert.equal(await val('batch'), '1')
  await click('prev')
  await click('confirmYes')
  await click('next')
  await click('confirmCancel')
  assert.equal(await val('batch'), '0')
  await p.fill('#edit2', '6')
  await p.press('#edit2', 'Enter')
  await p.fill('#edit3', '0')
  await click('ok3')
  assert(!(await p.isVisible('#edit0')))
  await click('next')
  assert.equal(await clip(), 'A5080F06,A6001F03')
  await click('ok4')
  await p.reload()
  assert.equal(await val('edit4'), '5')
  await p.fill('#edit5', '10')
  await click('ok5')
  await click('reportTop')
  // Compare all columns, empty separator rows and leading zeroes.
  const out = await clip()
  assert.equal(
    out,
    [
      'TEST01,A1024F02,8800100200381,420,420,O,IPR-001',
      ',A1024B14,8800100200381,6,5,1,',
      ',A1506F2A,8800100200381,4,6,2,',
      ',,,,,,',
      ',A3021B11,0012345678901,0,0,O,IPR-002',
      ',A5080F06,0012345678901,5,5,O,',
      ',A6001F03,0012345678901,10,10,O,',
    ]
      .join('\n')
      .replaceAll(',', '\t'),
  )
  await click('hideDone')
  await p.selectOption('#batch', '0')
  assert(!(await p.isVisible('#confirmAction')))
  await click('lookupOnly')
  await paste('A9001F07\t8800999900009\t9')
  await p.selectOption('#batch', '1')
  await click('ok6')
  await click('reportTop')
  assert.equal(await clip(), out)
  await p.fill('#ipr', '2')
  await p.click('.shift:nth-of-type(2)')
  assert.match(await clip(), /RACK BIN 개수: 6개\n처리 IPR 개수: 2개/)
  assert.deepEqual(errors, [])
})

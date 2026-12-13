import test, { after, before } from 'node:test'
import assert from 'node:assert/strict'
import { fileURLToPath } from 'node:url'
import { Box3, Group } from 'three'
import { createServer } from 'vite'
import { readModel } from './modelFixture.js'

// Resolve the same ?url imports as the app, without creating a GPU context.
let vite, engine
before(async () => {
  vite = await createServer({
    root: fileURLToPath(new URL('../../../', import.meta.url)), configFile: false,
    server: { middlewareMode: true, ws: false, hmr: false, watch: null }, optimizeDeps: { noDiscovery: true },
  })
  engine = await vite.ssrLoadModule('/src/three/atelier/atelierEngine.js')
})
after(() => vite?.close())

test('the initial station and room block readiness, then each secondary prop streams exactly once', async () => {
  for (const [station, prop] of Object.entries({
    codex: 'cabinet', daily: 'armillary', yesno: 'scale', journal: 'lectern', overview: null, ritual: null,
  })) {
    const calls = [], attached = [], streamed = []
    let ready = false, resume
    const gate = new Promise(resolve => { resume = resolve })
    const run = engine.loadAtelier(station, {
      async load(url) {
        const name = url.split('/').at(-1).split('.')[0]
        calls.push(name)
        if (name === (prop ? 'station-' + prop : 'atelier-room')) await gate
        return Object.assign(new Group(), { name })
      },
      prepare() {},
      attach: obj => attached.push(obj.name),
      start() {
        assert.ok(attached.includes('atelier-room'))
        if (prop) assert.ok(attached.includes('station-' + prop))
        ready = true
        return true
      },
      stream(obj) {
        assert.ok(ready && attached.includes(obj.name))
        streamed.push(obj.name)
      },
    })
    await new Promise(resolve => setImmediate(resolve))
    assert.equal(ready, false)
    assert.equal(calls.length, prop ? 5 : 4)
    resume()
    assert.equal(await run, true)
    assert.equal(calls.length, 8)
    assert.equal(new Set(calls).size, 8)
    assert.equal(streamed.length, prop ? 3 : 4)
  }
})

test('critical errors reject before readiness, while secondary failures report partial streaming', async () => {
  const boot = {
    async load(url) {
      if (url.includes('cabinet')) throw Error('offline')
      return new Group()
    },
    attach() {}, prepare() {}, start: () => true, stream() {},
  }
  await assert.rejects(engine.loadAtelier('codex', { ...boot, start: () => assert.fail() }), /offline/)
  assert.equal(await engine.loadAtelier('daily', boot), false)
})

test('static cabinet batches preserve the entire moving drawer hierarchy', async () => {
  const cabinet = await readModel('station-cabinet')
  const drawer = cabinet.getObjectByName('Cabinet_DrawerActive')
  const original = new Box3().setFromObject(drawer)
  engine.batchStatic(cabinet)
  cabinet.position.z = -3.15
  drawer.position.z += 0.175
  cabinet.updateMatrixWorld(true)
  const moved = new Box3().setFromObject(drawer)
  assert.ok(Math.abs(moved.max.z - original.max.z + 3.15 - 0.175) < 1e-6)
  drawer.traverse(child => assert.ok(child.visible))
  let draws = 0
  cabinet.traverseVisible(child => { if (child.isMesh) draws++ })
  assert.equal(draws, 19)
})

test('static batching explicitly protects the curved journal even if Codex is shared', async () => {
  const root = await readModel('station-lectern')
  const book = root.getObjectByName('Journal_Book')
  const page = book.children.find(mesh => mesh.material.name === 'Codex')
  root.add(page.clone(), page.clone())
  engine.batchStatic(root)
  assert.ok(page.visible && !page.userData.batched)
  assert.equal(root.children.filter(m => m.userData.batched).length, 2)
})

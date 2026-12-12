import test from 'node:test'
import assert from 'node:assert/strict'
import { readModel } from './modelFixture.js'
import { poseFor, expressionFor, asideTransform, createTarotMaster } from './tarotMaster3D.js'

const names = ['rest', 'greet', 'guide', 'divine', 'think', 'shuffle', 'celebrate', 'surprise']
test('all gestures have normalized local joint rotations and a valid expression', () => {
  for (const name of names) {
    const pose = poseFor(name)
    assert.equal(Object.keys(pose).length, 5)
    for (const q of Object.values(pose)) assert.ok(Math.abs(Math.hypot(...q) - 1) < 0.00001)
    const [eyes, mouth] = expressionFor(name)
    assert.ok(['Open', 'Closed', 'Happy'].includes(eyes))
    assert.ok(['Smile', 'Open', 'Surprised'].includes(mouth))
  }
  assert.deepEqual(poseFor('greet').ForearmR, [0.097035, -0.654723, -0.636205, 0.396441])
  assert.deepEqual(expressionFor('surprise'), ['Open', 'Surprised'])
  assert.deepEqual(expressionFor('divine'), ['Closed', 'Smile'])
  assert.deepEqual(asideTransform(true), { x: -1.42, yaw: 0.52 })
})

test('actual master GLB has exactly one eye and mouth variant through poses, blinks and stepAside', async () => {
  const scene = await readModel('tarot-master')
  const control = createTarotMaster(scene)
  const variants = []
  scene.traverse(obj => { if (/^Master_(Eyes(Open|Happy|Closed)|Mouth(Open|Smile|Surprised))$/.test(obj.name)) variants.push(obj) })
  assert.equal(variants.length, 6)
  for (const obj of variants) assert.deepEqual(obj.scale.toArray(), [1, 1, 1])
  for (const name of names) {
    control.setPose(name)
    control.triggerNod()
    for (let i = 0; i < 65; i++) {
      control.tick(0.1, 0, 0, false)
      for (const key of ['Eyes', 'Mouth']) assert.equal(variants.filter(obj => obj.visible && obj.name.includes(key)).length, 1)
    }
  }
  control.stepAside(true)
  for (let i = 0; i < 180; i++) control.tick(1 / 60, 0, 0, false)
  assert.ok(Math.abs(scene.position.x + 1.42) < 1e-5)
  assert.ok(Math.abs(scene.rotation.y - 0.52) < 1e-5)
  assert.equal(scene.getObjectByName('Master_Chair').parent, scene)
  control.stepAside(false)
  control.tick(1 / 60, 0, 0, true)
  assert.deepEqual(scene.position.toArray(), [0, 0, -1.46])

  // Verify gaze tracking & speaking lip-sync keep exactly one valid mouth/eye active
  control.setPose('guide')
  control.setLookTarget(0.6)
  control.setSpeaking(true)
  const head = scene.getObjectByName('Master_Head')
  for (let i = 0; i < 40; i++) {
    control.tick(1 / 30, 0, 0, false)
    for (const key of ['Eyes', 'Mouth']) assert.equal(variants.filter(obj => obj.visible && obj.name.includes(key)).length, 1)
  }
  assert.ok(head.quaternion.y > 0.04, 'head should turn toward positive X spotlight card')
  control.setSpeaking(false)
  control.setLookTarget(null)
})

test('ceremonial poses keep normalized joints, head in frame and hands above the table on the actual rig', async () => {
  const { Box3, Vector3 } = await import('three')
  const root = await readModel('tarot-master')
  const actor = createTarotMaster(root)
  const point = new Vector3()
  const bounds = new Box3(new Vector3(-0.39, 1.02, -1.85), new Vector3(0.39, 1.68, -1.00))
  const hands = []
  for (const side of ['L', 'R']) root.getObjectByName('Master_Forearm' + side).traverse(o => {
    if (o.material?.name === 'Mat_Skin') hands.push(o)
  })
  assert.equal(hands.length, 2)
  for (const pose of ['meditate', 'conduct', 'witness', 'bless']) {
    assert.notEqual(poseFor(pose), poseFor('rest'))
    for (const q of Object.values(poseFor(pose))) assert.ok(Math.abs(Math.hypot(...q) - 1) < 1e-5)
    actor.setPose(pose)
    actor.triggerNod()
    actor.setLookTarget(pose === 'witness' ? new Vector3(0.47, 1.06, -0.10) : null)
    for (let frame = 0; frame <= 48; frame++) {
      actor.setOrbit(frame / 48 * 1.43)
      actor.tick(1 / 30, 0, 0, false)
      root.updateMatrixWorld()
      assert.ok(bounds.containsBox(new Box3().setFromObject(root.getObjectByName('Master_Head'), true)), pose)
      for (const mesh of hands) {
        const pos = mesh.geometry.attributes.position
        for (let i = 0; i < pos.count; i++) {
          point.fromBufferAttribute(pos, i).applyMatrix4(mesh.matrixWorld)
          if (Math.hypot(point.x, point.z) < 1.18) assert.ok(point.y > 0.812, pose)
          assert.ok(Math.abs(point.x) > 0.04, pose)
        }
      }
    }
  }
  assert.equal(expressionFor('meditate')[0], 'Closed')
})

test('world gaze follows elevation and depth, and the GLB clear lens catches a single 420ms glint', async () => {
  const { Vector3 } = await import('three')
  const root = await readModel('tarot-master')
  const actor = createTarotMaster(root)
  let lens
  root.traverse(o => { if (o.material?.name === 'Mat_ClearLens') lens = o.material })
  const head = root.getObjectByName('Master_Head')
  actor.setPose('witness')
  actor.setLookTarget(new Vector3(0.3, 1.8, 1.3))
  actor.tick(1, 0, 0, false)
  assert.ok(head.rotation.x < 0 && head.rotation.y > 0)
  const yaw = head.rotation.y
  actor.setLookTarget(new Vector3(0.3, 0.85, -0.5))
  actor.tick(1, 0, 0, false)
  assert.ok(head.rotation.x > 0 && head.rotation.y > yaw)
  actor.setLookTarget(null)
  actor.tick(1, 0, 0, false)
  assert.ok(Math.abs(head.rotation.y) < 0.001)
  assert.equal(lens.emissiveIntensity, 0)
  actor.triggerGlassesGlint()
  actor.tick(0.21, 0, 0, false)
  assert.equal(lens.emissive.getHex(), 0xffda8c)
  assert.equal(lens.emissiveIntensity, 0.38)
  actor.tick(0.21, 0, 0, false)
  assert.equal(lens.emissiveIntensity, 0)
})

test('actor anticipates, glances back at the linked card, phrases with the forearm and rests on release', async () => {
  const { Vector3 } = await import('three')
  const root = await readModel('tarot-master')
  const actor = createTarotMaster(root)
  const head = root.getObjectByName('Master_Head')
  const arm = root.getObjectByName('Master_ForearmR')
  const hero = new Vector3(0.42, 0.82, -0.15)
  const linked = new Vector3(-0.42, 0.82, -0.15)
  const player = new Vector3(0, 1.82, 1.26)
  function run(count) {
    for (let i = 0; i < count; i++) {
      actor.directGaze(0.01, hero, linked, player, false)
      actor.tick(0.01, 0, 0, false)
    }
  }
  actor.perform({ kind: 'card', pose: 'think', emotion: 'remember', weight: 0.9 })
  run(11)
  assert.ok(head.rotation.y > 0.2)
  hero.y = 1.06
  run(87)
  assert.ok(head.rotation.y < -0.15 && head.rotation.z > 0.02)
  run(80)
  assert.ok(head.rotation.y > 0.15)
  actor.perform({ kind: 'card', pose: 'guide', emotion: 'reassure', weight: 0.9 })
  run(60)
  const still = arm.quaternion.clone()
  actor.setSpeaking(true)
  actor.triggerSpeakPulse()
  run(22)
  assert.ok(still.angleTo(arm.quaternion) > 0.045)
  actor.perform({ kind: 'advice', emotion: 'release' })
  actor.triggerSpeakPulse(true)
  run(200)
  const final = arm.quaternion.clone()
  run(50)
  assert.ok(final.angleTo(arm.quaternion) < 1e-5)
  assert.ok(Math.abs(head.rotation.y) < 1e-4 && head.rotation.x < 0)
})

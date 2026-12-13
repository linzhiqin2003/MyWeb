import * as T from 'three'
import { createSlotRingMaterial, createThreadMaterial, createStardustMaterial } from './shaders.js'

const paths = {
  three_card: [[0, 1, 2]], situation_action_outcome: [[1, 0], [1, 2]],
  cross: [[1, 0, 2], [3, 0, 4]], decision: [[3, 0, 1], [0, 2], [0, 4]],
  relationship: [[0, 2, 1], [2, 3], [4, 3, 5]], horseshoe: [[0, 1, 2, 3, 4, 5, 6]],
  shadow: [[0, 1, 3, 2, 0]], elemental: [[0, 1, 3, 2, 0]], year_ahead: [[0, 1, 2, 3]],
  celtic_cross: [[0, 2, 3, 4, 5], [6, 7, 8, 9]],
}

export function createDeckEffects(scene) {
  const plane = new T.PlaneGeometry(0.44, 0.44).rotateX(-Math.PI / 2)
  const rings = new T.InstancedMesh(plane, createSlotRingMaterial(), 10)
  rings.frustumCulled = false
  rings.instanceMatrix.setUsage(T.DynamicDrawUsage)
  const attrs = ['aActive', 'aFilled', 'aBurst', 'aLift', 'aResonance', 'aScale'].map(name => {
    const attribute = new T.InstancedBufferAttribute(new Float32Array(10), 1).setUsage(T.DynamicDrawUsage)
    plane.setAttribute(name, attribute)
    return attribute
  })
  const matrix = new T.Matrix4()
  const bursts = new Float32Array(10).fill(-1)
  const geometry = new T.BufferGeometry()
  const position = new T.BufferAttribute(new Float32Array(48 * 3), 3).setUsage(T.DynamicDrawUsage)
  const progress = new T.BufferAttribute(new Float32Array(48), 1)
  const branch = new T.BufferAttribute(new Float32Array(48), 1)
  geometry.setAttribute('position', position).setAttribute('aProgress', progress).setAttribute('aBranch', branch)
  const causal = new T.BufferAttribute(new Float32Array(48), 1).setUsage(T.DynamicDrawUsage)
  geometry.setAttribute('aCausal', causal)
  const threads = new T.LineSegments(geometry, createThreadMaterial())
  threads.frustumCulled = false
  const lines = threads.material.uniforms
  const edges = new Uint8Array(48)
  const anchors = new Float32Array(30)
  const rotations = new Float32Array(10)
  let baseCount = 0, vertices = 0, dirty = true, hero = -1, links = [], sharedAnchor = -1

  const particles = new T.BufferGeometry()
  const origins = new T.BufferAttribute(new Float32Array(96), 3)
  const born = new T.BufferAttribute(new Float32Array(32).fill(-10), 1)
  const seeds = new T.BufferAttribute(new Float32Array(32), 1)
  for (let i = 0; i < 32; i++) seeds.setX(i, (i * 0.618034) % 1)
  particles.setAttribute('position', origins).setAttribute('aBorn', born).setAttribute('aSeed', seeds)
  const sparks = new T.Points(particles, createStardustMaterial())
  sparks.frustumCulled = false
  const point = new T.Vector3()
  let cursor = 0, last = -10
  scene.add(rings, threads, sparks)

  function layout(spread, slots) {
    const chains = paths[spread.name] || [slots.map(s => s.index)]
    vertices = 0
    for (let b = 0; b < chains.length; b++) {
      const chain = chains[b]
      for (let i = 1; i < chain.length && vertices < 48; i++) {
        const a = slots[chain[i - 1]], c = slots[chain[i]]
        if (!a || !c || (a.x === c.x && a.z === c.z)) continue
        branch.setX(vertices, b).setX(vertices + 1, b)
        edges[vertices++] = a.index
        edges[vertices++] = c.index
      }
    }
    for (let i = 0; i < vertices; i += 2) {
      if (spread.name === 'situation_action_outcome') progress.setX(i, 0).setX(i + 1, 1)
      else progress.setX(i, i / vertices).setX(i + 1, (i + 2) / vertices)
    }
    progress.needsUpdate = branch.needsUpdate = true
    baseCount = vertices
    rings.count = slots.length
    connect(hero, links)
    dirty = true
  }

  function connect(index = -1, references = []) {
    hero = index
    links = references
    sharedAnchor = -1
    vertices = baseCount
    causal.array.fill(0)
    for (const ref of links) {
      if (ref < 0 || ref >= rings.count || ref === hero || hero < 0 || hero >= rings.count) continue
      let i = 0
      for (; i < vertices; i += 2) {
        if ((edges[i] === ref && edges[i + 1] === hero) ||
            (edges[i] === hero && edges[i + 1] === ref)) break
      }
      // Non-neighbouring cards can echo one another. Borrow two spare vertices
      // from the same LineSegments buffer, then release them at the next beat.
      if (i === vertices) {
        if (vertices + 2 > edges.length) break
        edges[vertices++] = ref
        edges[vertices++] = hero
        progress.setX(i, 0).setX(i + 1, 0.95)
        branch.setX(i, 0).setX(i + 1, 0)
        progress.needsUpdate = branch.needsUpdate = true
      }
      causal.setX(i, 1).setX(i + 1, 1)
    }
    causal.needsUpdate = true
    geometry.setDrawRange(0, vertices)
    dirty = true
  }

  function slot(i, from, to, entry, active, filled, weight, echo, dt, reduced) {
    const x = T.MathUtils.lerp(from.x, to.x, entry)
    const z = T.MathUtils.lerp(from.z, to.z, entry)
    const scale = T.MathUtils.lerp(from.scale, to.scale, entry)
    const angle = T.MathUtils.lerp(from.rotY, to.rotY, entry)
    // Only the outline scales with the card. The ripple is measured in metres.
    const j = i * 3
    if (dirty || rotations[i] !== Math.fround(angle) || anchors[j] !== Math.fround(x) || anchors[j + 1] !== Math.fround(z) || anchors[j + 2] !== Math.fround(scale)) {
      anchors[j] = x
      anchors[j + 1] = z
      anchors[j + 2] = scale
      rotations[i] = angle
      matrix.makeRotationY(angle).setPosition(x, 0.8135, z)
      rings.setMatrixAt(i, matrix)
      attrs[5].setX(i, scale)
      dirty = true
    }
    if (bursts[i] >= 0) {
      bursts[i] += dt / 0.32
      if (reduced || bursts[i] >= 1) bursts[i] = -1
    }
    attrs[0].setX(i, Number(active))
    attrs[1].setX(i, Number(filled))
    attrs[2].setX(i, bursts[i])
    attrs[3].setX(i, weight)
    attrs[4].setX(i, echo)
  }

  function emit(mesh, time) {
    if (time - last < 0.20) return
    last = time
    for (let i = 0; i < 10; i++) {
      point.set(0.0825, 0, (i / 9 - 0.5) * 0.285).multiplyScalar(mesh.scale.x)
        .applyQuaternion(mesh.quaternion).add(mesh.position)
      origins.setXYZ(cursor, point.x, point.y, point.z)
      born.setX(cursor, time)
      cursor = (cursor + 1) % 32
    }
    origins.needsUpdate = born.needsUpdate = true
  }

  function tick(time, visible, echo, opacity, heroMesh) {
    rings.visible = visible
    threads.visible = visible && vertices > 0 && lines.uTrace.value > 0 && opacity > 0
    sparks.visible = visible && time - last < 0.65
    sparks.material.uniforms.uTime.value = time
    if (!visible) return
    rings.material.uniforms.uTime.value = time
    lines.uEcho.value = echo
    lines.uOpacity.value = opacity
    lines.uLink.value = hero >= 0 ? attrs[3].getX(hero) : 0
    for (let i = 0; i < 5; i++) attrs[i].needsUpdate = true
    if (!dirty && sharedAnchor < 0) return
    for (let i = 0; i < vertices; i++) {
      const k = edges[i] * 3
      position.setXYZ(i, anchors[k], 0.8129, anchors[k + 1])
    }
    // The Celtic pair shares a single slot. Extend its thread towards the
    // projected foot of the rising hero instead of drawing a zero-length line.
    for (let i = baseCount; i < vertices; i += 2) {
      const a = edges[i] * 3, b = edges[i + 1] * 3
      if (heroMesh && anchors[a] === anchors[b] && anchors[a + 1] === anchors[b + 1]) {
        sharedAnchor = i + 1
        position.setXYZ(sharedAnchor, heroMesh.position.x, 0.8129, heroMesh.position.z)
      }
    }
    position.needsUpdate = true
    if (dirty) rings.instanceMatrix.needsUpdate = attrs[5].needsUpdate = true
    dirty = false
  }
  function cancel() {
    connect()
    bursts.fill(-1)
    lines.uTrace.value = 0
    threads.visible = sparks.visible = false
    last = -10
  }
  return {
    layout, slot, tick, emit, cancel, connect,
    pulseRings(time) { rings.material.uniforms.uTime.value = time },
    ringCount(count) { rings.count = count },
    burst(index) { bursts[index] = 0 },
    trace(value) { lines.uTrace.value = value },
  }
}

// Separate geometry for raised arcs. The ten ritual ring instances never change capacity.
export function createReadingThreads(scene) {
  const silk = new T.MeshBasicMaterial({ color: 0xffce73, transparent: true, opacity: .9,
    depthWrite: false, blending: T.AdditiveBlending, toneMapped: false })
  const ring = new T.Mesh(new T.RingGeometry(.171, .174, 80).rotateX(-Math.PI/2), silk.clone())
  ring.material.forceSinglePass = silk.forceSinglePass = true
  ring.material.side = T.DoubleSide
  const strands = Array.from({ length: 2 }, () => {
    const geometry = new T.BufferGeometry()
    geometry.setAttribute('position',new T.BufferAttribute(new Float32Array(33*6),3).setUsage(T.DynamicDrawUsage))
    const indices=[]
    for (let i=0;i<64;i+=2) indices.push(i,i+1,i+2,i+1,i+3,i+2)
    geometry.setIndex(indices)
    const mesh = new T.Mesh(geometry,silk)
    mesh.frustumCulled = false
    return mesh
  })
  silk.side = T.DoubleSide
  scene.add(ring,...strands)
  function hide() {
    ring.visible = false
    for (const strand of strands) strand.visible=false
  }
  hide()
  function tick(origin, targets, pool, time, extra) {
    hide()
    if (!origin) return
    const a=origin.position
    if (extra) {
      ring.visible = true
      ring.position.set(a.x,.817,a.z)
      ring.scale.setScalar(origin.scale.x * (1+.04*Math.sin(time*3)))
      ring.material.opacity = .78+.2*Math.sin(time*3)
    }
    for (let j=0;j<Math.min(2,targets.length);j++) {
      const b=pool[targets[j]]?.mesh.position
      if (!b) continue
      const strand=strands[j], points=strand.geometry.attributes.position
      strand.visible=true
      for (let i=0;i<=32;i++) {
        const t=i/32, arch=Math.sin(Math.PI*t)
        const x=a.x+(b.x-a.x)*t, z=a.z+(b.z-a.z)*t
        const y=a.y+(b.y-a.y)*t+.008+arch*(.082+.012*Math.sin(time*2+t*5))
        const w=.0015+.001*arch
        points.setXYZ(i*2,x-w,y-w,z+w)
        points.setXYZ(i*2+1,x+w,y+w,z-w)
      }
      points.needsUpdate=true
    }
  }
  return {tick, hide}
}

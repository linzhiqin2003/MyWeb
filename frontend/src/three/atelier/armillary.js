import { MathUtils, Quaternion, Vector3 } from 'three'

// Least-variance axes of the three baked Orichalcum ring meshes in GLB space.
// The zenith meridians share world Y, at three distinct longitudes.
const normals = [[0, 0.283840, 0.958872], [0.222969, 0.952276, 0.208460], [-0.730365, 0.426660, 0.533411]]
const rates = [0.09, 0.135, -0.17, -0.24]

export function createArmillary() {
  const parts = []
  const start = rates.map(() => new Quaternion())
  const targets = normals.map((v, i) => {
    const longitude = [0, Math.PI / 3, -Math.PI / 3][i]
    return new Quaternion().setFromUnitVectors(new Vector3(...v).normalize(),
      new Vector3(Math.sin(longitude), 0, Math.cos(longitude)))
  })
  targets.push(new Quaternion())
  let conjunction = -1, release = false, pulse = 0
  const gilding = []
  let time = -1, core, aligned = false

  function attach(root) {
    for (const name of ['RingOuter', 'RingMid', 'RingInner', 'Core']) parts.push(root.getObjectByName('Armillary_' + name))
    for (const name of ['Outer','Mid','Inner']) {
      const rim = root.getObjectByName('Armillary_Ring'+name+'_3')
      rim.material = rim.material.clone()
      rim.material.emissive.set(0xffc75e)
      rim.material.emissiveIntensity = 0
      gilding.push(rim.material)
    }
    const brass = root.getObjectByName('Armillary_Core_2')
    core = brass.material = brass.material.clone()
    core.emissive.set(0xffda8c)
    core.emissiveIntensity = 0
    if (time >= 0) capture()
  }
  function capture() {
    for (let i = 0; i < parts.length; i++) start[i].copy(parts[i].quaternion)
  }
  function tick(dt, reduced) {
    if (conjunction >= 0) {
      pulse += dt
      conjunction = reduced ? (release ? 2.6 : 2) : Math.min(release ? 2.6 : 2, conjunction+dt)
      const fade = 1-MathUtils.smootherstep(conjunction,2.25,2.6)
      for (let i=0; i<parts.length; i++) {
        const a = MathUtils.smootherstep(conjunction,.18*i,1.15+.18*i)
        parts[i].quaternion.slerpQuaternions(start[i],targets[i],a)
        if (!reduced) parts[i].rotateY((i%2 ? -1 : 1)*(.55*Math.sin(a*Math.PI)+.1*Math.sin(pulse*2+i)*a*fade))
        if (i<3) gilding[i].emissiveIntensity = a*fade*(reduced ? .17 : .3+.21*Math.sin(pulse*4-i))
      }
      if (core) core.emissiveIntensity = fade*(reduced ? .21 : .76+.44*Math.sin(pulse*4))
      if (conjunction >= 2.6) { conjunction = time = -1 }
      return
    }
    const before = time
    if (time >= 0) {
      time = reduced ? 1.8 : time + dt
      if (time >= 1.10) aligned = true
    }
    if (parts.length) {
      if (time < 0) {
        if (reduced) return
        parts[0].rotateY(dt * rates[0])
        parts[1].rotateX(dt * rates[1])
        parts[2].rotateZ(dt * rates[2])
        parts[3].rotateY(dt * rates[3])
      } else {
        if (before < 0.35) {
          const spin = Math.min(0.35, time) ** 2 - before ** 2
          parts[0].rotateY(4.8 * spin)
          parts[1].rotateX(-6.2 * spin)
          parts[2].rotateZ(7.4 * spin)
          parts[3].rotateY(-3.2 * spin)
          capture()
        }
        const a = MathUtils.smootherstep(time, 0.35, 0.95)
        for (let i = 0; i < parts.length; i++) parts[i].quaternion.slerpQuaternions(start[i], targets[i], a)
        core.emissiveIntensity = 0.47 * MathUtils.smootherstep(time, 0.95, 1.05) * (1 - MathUtils.smootherstep(time, 1.10, 1.55))
      }
    }
    if (time >= 1.8) time = -1
  }
  return {
    attach, tick,
    align() { aligned = false; time = 0 },
    conjoin() { capture(); pulse = conjunction = 0; release = false },
    release() { release = true },
    get conjoined() { return release && conjunction < 0 },
    reset() {
      conjunction = -1
      release = false
      for (const rim of gilding) rim.emissiveIntensity = 0
      time = -1
      aligned = false
      if (core) core.emissiveIntensity = 0
    },
    get aligned() { return aligned },
  }
}

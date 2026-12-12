import { Euler, Quaternion, Vector3, MathUtils } from 'three'
import { dampAlpha } from './navigation.js'

const I = [0, 0, 0, 1]
const rest = { ArmL: I, ForearmL: I, ArmR: I, ForearmR: I, Head: I }
const greet = {
  ...rest, ArmR: [-0.051025, -0.12607, -0.224158, 0.965016],
  ForearmR: [0.097035, -0.654723, -0.636205, 0.396441],
  Head: [-0.028242, -0.03642, 0.060079, 0.997129],
}
const guide = {
  ...rest, ForearmL: [-0.037795, 0.060281, 0.096592, 0.992778],
  ForearmR: [-0.037795, -0.060281, -0.096592, 0.992778],
  Head: [0.016522, 0.034426, -0.026766, 0.998912],
}
const divine = {
  ArmL: [0.047579, -0.02129, -0.062901, 0.996658],
  ForearmL: [-0.273328, -0.039446, 0.626539, 0.728825],
  ArmR: [0.047579, 0.02129, 0.062901, 0.996658],
  ForearmR: [-0.273328, 0.039446, -0.626539, 0.728825],
  Head: [0.095846, 0, 0, 0.995396],
}
const joint = (x, y, z) => new Quaternion().setFromEuler(new Euler(x, y, z)).normalize().toArray()
const meditate = {
  ...guide, Head: joint(Math.PI / 20, 0, 0),
  ForearmL: joint(-0.30, -0.08, 0.56), ForearmR: joint(-0.30, 0.08, -0.56),
}
const split = {
  ...guide, Head: joint(0.10, 0, 0),
  ArmL: joint(0.03, -0.04, -0.13), ArmR: joint(0.03, 0.04, 0.13),
  ForearmL: joint(-0.37, -0.16, 0.42), ForearmR: joint(-0.37, 0.16, -0.42),
}
const conduct = {
  ...divine, Head: joint(0.08, 0, 0),
  ForearmL: joint(-0.56, -0.12, 0.83), ForearmR: joint(-0.56, 0.12, -0.83),
}
const witness = { ...guide, Head: I }
const bless = {
  ...guide, Head: I, ArmR: joint(-0.16, -0.06, -0.11), ForearmR: joint(-0.39, 0.10, -0.65),
}
const poses = {
  meditate, split, conduct, witness, bless,
  rest, greet, guide, divine,
  welcome: { ...rest, Head: joint(-0.035, 0, -0.055) },
  think: { ...guide, Head: divine.Head },
  shuffle: { ...divine, Head: guide.Head },
  celebrate: { ...greet, ForearmL: guide.ForearmL },
  surprise: { ...guide, Head: greet.Head },
}
const expressions = {
  meditate: ['Closed', 'Smile'], split: ['Open', 'Smile'], conduct: ['Open', 'Smile'],
  witness: ['Open', 'Smile'], bless: ['Open', 'Smile'],
  welcome: ['Happy', 'Smile'],
  rest: ['Open', 'Smile'], greet: ['Happy', 'Open'], guide: ['Open', 'Smile'],
  divine: ['Closed', 'Smile'], think: ['Open', 'Smile'], shuffle: ['Closed', 'Smile'],
  celebrate: ['Happy', 'Smile'], surprise: ['Open', 'Surprised'],
}

export const poseFor = name => poses[name] || rest
export const expressionFor = name => expressions[name] || expressions.rest
export const asideTransform = aside => aside ? { x: -1.42, yaw: 0.52 } : { x: 0, yaw: 0 }

export function createTarotMaster(root) {
  root.position.set(0, 0, -1.46)
  const node = name => root.getObjectByName('Master_' + name)
  const body = node('BodyRoot')
  const base = body.position.y
  const joints = Object.keys(rest).map(key => ({ key, object: node(key) }))
  const eyes = ['Open', 'Happy', 'Closed'].map(id => node('Eyes' + id))
  const mouths = ['Open', 'Smile', 'Surprised'].map(id => node('Mouth' + id))
  for (const mesh of [...eyes, ...mouths]) mesh.scale.setScalar(1)

  let lens
  root.traverse(obj => {
    if (obj.material?.name === 'Mat_ClearLens') lens = obj.material
  })
  if (lens) { lens.emissive.set(0xffda8c); lens.emissiveIntensity = 0 }
  const head = node('Head')
  const eye = new Vector3(), gaze = new Vector3()
  const target = new Quaternion()
  const look = new Quaternion()
  const gesture = new Quaternion()
  const angles = new Euler()
  let poseName = 'rest'
  let pose = rest
  let expression = expressions.rest
  let blink = false
  let blinkIn = 4 + Math.random() * 2
  let destination = asideTransform(false)
  let nod = 1
  let clock = 0
  let tracking = false, glint = 1, pulse = 1, orbit = 0
  let speaking = false, emotion = '', weight = 0.5, beatTime = 0, cardBeat = false
  let finalClause = false
  const sight = new Vector3()

  function face() {
    const eyeIndex = blink || expression[0] === 'Closed' ? 2 : expression[0] === 'Happy' ? 1 : 0
    const mouth = speaking && Math.sin(clock * 14) > 0.35 && expression[1] === 'Smile'
      ? 'Open'
      : expression[1]
    for (let i = 0; i < 3; i++) {
      eyes[i].visible = i === eyeIndex
      mouths[i].visible = i === (mouth === 'Open' ? 0 : mouth === 'Smile' ? 1 : 2)
    }
  }

  function setPose(name) {
    emotion = ''
    cardBeat = finalClause = false
    weight = 0.5
    poseName = name || 'rest'
    pose = poseFor(poseName)
    expression = expressionFor(poseName)
    face()
  }

  function setLookTarget(world) {
    tracking = Number.isFinite(world) || !!world?.isVector3
    if (Number.isFinite(world)) gaze.set(world, 0.82, 0)
    else if (tracking) gaze.copy(world)
  }

  function perform(beat) {
    setPose(beat.kind === 'advice' ? 'bless' : beat.pose || 'guide')
    cardBeat = beat.kind === 'card'
    emotion = beat.emotion || 'observe'
    weight = MathUtils.clamp(beat.weight ?? 0.5, 0, 1)
    beatTime = 0
    pulse = nod = 1
    if (beat.kind === 'opening' || beat.kind === 'narrative') nod = 0
  }

  function directGaze(dt, hero, linked, player, reduced) {
    beatTime = reduced ? 10 : beatTime + dt
    if (!cardBeat || !hero) {
      setLookTarget(player)
      return
    }
    // Acquire the stationary card first, track its flight, then revisit
    // the remembered cause for a single clause before returning to it.
    sight.copy(hero)
    if (!reduced && (emotion === 'remember' || emotion === 'question')) {
      const glance = MathUtils.smootherstep(beatTime, 0.65, 0.86)
        * (1 - MathUtils.smootherstep(beatTime, 1.02 + weight * 0.2, 1.34 + weight * 0.2))
      sight.lerp(linked || player, glance)
    }
    if (emotion === 'release' || emotion === 'reassure' || emotion === 'question') {
      sight.lerp(player, MathUtils.smootherstep(beatTime, 1.52, 1.92 + 0.20 * weight))
    }
    setLookTarget(sight)
  }

  function setSpeaking(active) {
    const next = Boolean(active)
    if (next !== speaking) {
      speaking = next
      face()
    }
  }

  setPose('rest')

  function tick(dt, x, y, reduced) {
    if (!reduced) clock += dt
    glint = reduced ? 1 : Math.min(1, glint + dt / 0.42)
    pulse = reduced ? 1 : Math.min(1, pulse + dt / 0.38)
    if (lens) lens.emissiveIntensity = glint === 1 ? 0 : 0.38 * Math.sin(glint * Math.PI) ** 2
    if (reduced && blink) {
      blink = false
      face()
    }
    if (!reduced) blinkIn -= dt
    if (blinkIn <= 0) {
      blink = !blink
      blinkIn = blink ? 0.14 : 4 + Math.random() * 2
      face()
    } else if (speaking && !reduced) {
      face()
    }

    nod = Math.min(1, nod + dt / 0.52)
    const slide = reduced ? 1 : dampAlpha(5, dt)
    root.position.x += (destination.x - root.position.x) * slide
    root.rotation.y += (destination.yaw - root.rotation.y) * slide

    // Gentle living breathing + soft speaking cadence bounce
    const still = emotion === 'release' && (finalClause || beatTime > 1.25)
    const speakingMotion = speaking && !reduced && !still
    const talkBob = speakingMotion ? Math.abs(Math.sin(clock * 7.2)) * 0.004 : 0
    const breath = emotion === 'release' ? 1 - MathUtils.smootherstep(beatTime, 0.45, 1.25) : 1
    body.position.y = base + (reduced ? 0 : Math.sin(clock * 1.85) * 0.005 * breath + talkBob)

    const alpha = reduced ? 1 : dampAlpha(9, dt)
    let headYaw = x * 0.14, headPitch = -y * 0.075
    if (tracking) {
      eye.copy(head.position)
      eye.y += 0.16
      head.parent.localToWorld(eye)
      eye.subVectors(gaze, eye)
      headYaw = MathUtils.clamp(Math.atan2(eye.x, eye.z) - root.rotation.y, -0.38, 0.38)
      headPitch = MathUtils.clamp(-Math.atan2(eye.y, Math.hypot(eye.x, eye.z)), -0.18, 0.34)
    }
    if (!reduced) headPitch += Math.sin(nod * Math.PI) * 0.12 + (speakingMotion ? Math.sin(clock * 6.4) * 0.022 : 0)
    const reflective = cardBeat && (emotion === 'question' || emotion === 'remember')
    const tilt = reflective && !reduced ? (emotion === 'question' ? -1 : 1) * (0.024 + 0.048 * weight)
      * MathUtils.smootherstep(beatTime, 0.2, 0.6) * (1 - MathUtils.smootherstep(beatTime, 1.3, 1.9)) : 0
    angles.set(headPitch, headYaw, tilt + (speakingMotion ? Math.sin(clock * 3.1) * 0.018 : 0))
    look.setFromEuler(angles)
    for (let i = 0; i < joints.length; i++) {
      const joint = joints[i]
      target.fromArray(pose[joint.key]).normalize()
      if (joint.key === 'Head') target.multiply(look)
      else if (!reduced) {
        if (poseName === 'conduct' && (joint.key === 'ForearmL' || joint.key === 'ForearmR')) {
          const sign = joint.key === 'ForearmL' ? 1 : -1
          angles.set(Math.sin(orbit * 4) * 0.14, Math.cos(orbit * 4) * 0.18 * sign, 0)
          target.multiply(gesture.setFromEuler(angles))
        } else if (poseName === 'shuffle' && (joint.key === 'ForearmL' || joint.key === 'ForearmR')) {
          const sign = joint.key === 'ForearmL' ? 1 : -1
          angles.set(Math.sin(clock * 8.5 + sign) * 0.11, Math.cos(clock * 6.5) * 0.14 * sign, 0)
          target.multiply(gesture.setFromEuler(angles))
        } else if (poseName === 'greet' && joint.key === 'ForearmR') {
          angles.set(0, 0, Math.sin(clock * 7.5) * 0.16)
          target.multiply(gesture.setFromEuler(angles))
        } else if (!still && (speaking || pulse < 1) && poseName !== 'witness' && (joint.key === 'ForearmL' || joint.key === 'ForearmR')) {
          const sign = joint.key === 'ForearmL' ? 1 : -1
          const strength = (0.52 + weight * 0.65) * (reflective ? 0.36 : emotion === 'reassure' ? 1.12 : 1)
          angles.set(-0.12 * Math.sin(pulse * Math.PI) * strength, 0, Math.cos(clock * 4.1) * 0.04 * sign * strength)
          target.multiply(gesture.setFromEuler(angles))
        }
      }
      const follow = joint.key === 'Head' && cardBeat && beatTime < 0.42 && !reduced ? dampAlpha(20, dt) : alpha
      joint.object.quaternion.slerp(target, follow)
    }
  }

  return {
    setPose, perform, directGaze,
    setLookTarget,
    setSpeaking,
    tick,
    stepAside(value) { destination = asideTransform(value) },
    endShuffle() { glint = 1; orbit = 0; nod = 1; setPose('guide') },
    setOrbit(value) { orbit = value },
    triggerGlassesGlint() { glint = 0 },
    triggerSpeakPulse(last = false) {
      finalClause = last
      pulse = last && emotion === 'release' ? 1 : 0
    },
    triggerNod() { nod = 0 },
  }
}

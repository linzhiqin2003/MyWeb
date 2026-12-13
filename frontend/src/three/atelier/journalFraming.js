import { MathUtils, Matrix4, Quaternion, Vector3 } from 'three'

// Fit the visible half (or both halves) of the *paper*, never the lectern.
// Solve in camera slopes first, then move the optical centre into the safe area.
export function solveJournalFrame(mesh, { width, height, mode, safeTop = 0, bottomBoundary = height }) {
  mesh.updateWorldMatrix(true, false)
  const { position, uv, aLeaf } = mesh.geometry.attributes
  const vertices = []
  let tl, tr, bl
  for (let i = 0; i < position.count; i++) {
    if (aLeaf?.getX(i)) continue
    const u = uv.getX(i), v = uv.getY(i)
    const p = new Vector3().fromBufferAttribute(position, i).applyMatrix4(mesh.matrixWorld)
    if (u === 0 && v === 0) tl = p
    if (u === 0 && v === 1) bl = p
    if (u === 1 && v === 0) tr = p
    if (mode === 'index' && u > 0.5 || mode === 'detail' && u < 0.5) continue
    vertices.push(p)
  }
  const across = tr.clone().sub(tl)
  const centre = tl.clone().lerp(bl, 0.5).addScaledVector(across,
    mode === 'spread' ? 0.5 : mode === 'index' ? 0.25 : 0.75)
  const right = across.normalize()
  const up = tl.clone().sub(bl).normalize()
  const back = new Vector3().crossVectors(right, up).normalize()
  back.applyAxisAngle(right, MathUtils.degToRad(4))
  up.crossVectors(back, right)
  const eye = centre.addScaledVector(back, 1.2)
  const rotation = new Quaternion().setFromRotationMatrix(new Matrix4().makeBasis(right, up, back))
  let left = Infinity, top = Infinity, bottom = -Infinity, end = -Infinity
  for (const p of vertices) {
    p.sub(eye)
    const depth = -p.dot(back)
    const x = p.dot(right) / depth, y = -p.dot(up) / depth
    left = Math.min(left, x)
    end = Math.max(end, x)
    top = Math.min(top, y)
    bottom = Math.max(bottom, y)
  }
  const upper = safeTop + 8, lower = bottomBoundary - 21
  const maxWidth = Math.min(width - 33, height * (mode === 'spread' ? 0.88 : 0.58))
  const focal = Math.max(1, Math.min(maxWidth / (end - left), (lower - upper) / (bottom - top)))
  const pageWidth = (end - left) * focal / (mode === 'spread' ? 2 : 1)
  return {
    eye, rotation, pageWidth,
    fov: MathUtils.radToDeg(2 * Math.atan(height / (2 * focal))),
    offsetX: (left + end) * focal / 2,
    offsetY: (height - upper - lower + (top + bottom) * focal) / 2,
    side: (width - (end - left) * focal) / 2,
    bottom: bottomBoundary - (upper + lower + (bottom - top) * focal) / 2,
  }
}

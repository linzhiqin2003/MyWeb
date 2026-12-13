export const ATELIER_PORTRAIT = '(max-width: 767px), (max-aspect-ratio: 17/20)'

// One coordinate system for the HUD, bottom sheets, static table and WebGL lens.
// visualViewport can pan independently of the layout viewport on iOS.
export function observeAtelierViewport(root, update) {
  const viewport = window.visualViewport
  const mobile = matchMedia(ATELIER_PORTRAIT)
  const resize = new ResizeObserver(measure)
  const changes = new MutationObserver(bind)
  const hud = root.querySelector('.at-top')
  const px = (key, value) => root.style.setProperty(key, value + 'px')
  let panels = []

  function measure() {
    const frame = root.getBoundingClientRect()
    const keyboard = viewport && frame.height - viewport.height > 80
    const inset = keyboard ? Math.max(0, frame.bottom - viewport.offsetTop - viewport.height) : 0
    const hudBottom = hud.getBoundingClientRect().bottom - frame.top
    px('--hud-bottom', hudBottom)
    px('--keyboard', inset)
    root.classList.toggle('at-keyboard', Boolean(keyboard))
    const safe = Math.max(hudBottom + 8, keyboard ? viewport.offsetTop + 6 : 0)
    px('--safe-top', safe)
    let top = frame.height - inset, readingTop = 0
    for (const panel of panels) {
      if (panel.matches('.at-side') && !mobile.matches) continue
      if (panel.matches('.at-fade-leave-active')) continue
      const rect = panel.getBoundingClientRect()
      if (panel.classList.contains('at-reading-probe')) {
        readingTop = rect.top - frame.top
        continue
      }
      if (rect.height) top = Math.min(top, rect.top - frame.top)
    }
    px('--panel-top', top)
    update({ top, readingTop, height: frame.height - top, safe })
  }
  function bind() {
    resize.disconnect()
    panels = [...root.querySelectorAll('.at-veil, .at-dialogue, .at-side, .at-oracle, .at-overview, .at-shuffle, .at-actions, .journal-controls, .at-progress:not(.picking)')]
    for (const el of [root, hud, ...panels]) resize.observe(el)
    measure()
  }
  changes.observe(root, { childList: true })
  viewport?.addEventListener('resize', measure)
  viewport?.addEventListener('scroll', measure)
  mobile.addEventListener('change', measure)
  bind()
  return () => {
    changes.disconnect()
    resize.disconnect()
    viewport?.removeEventListener('resize', measure)
    viewport?.removeEventListener('scroll', measure)
    mobile.removeEventListener('change', measure)
  }
}

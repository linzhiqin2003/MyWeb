import { fileURLToPath } from 'node:url'
import { createServer } from 'vite'

// Load the same Vite modules as the app (JSON imports, import.meta.env, Vue lifecycle).
// Substitute only the GPU and router, and control completion of actual API promises.
export async function loadAtelierFixture() {
  const vite = await createServer({
    root: fileURLToPath(new URL('../../../', import.meta.url)), configFile: false,
    server: { middlewareMode: true, ws: false, hmr: false, watch: null }, optimizeDeps: { noDiscovery: true },
    plugins: [{
      name: 'headless-atelier',
      load(id) {
        if (id.endsWith('/atelierEngine.js')) return 'export const createAtelierEngine = (...args) => globalThis.makeEngine(...args)'
      },
    }],
  })
  const data = await vite.ssrLoadModule('/src/composables/useTarotData.js')
  const api = (await vite.ssrLoadModule('/src/api/tarot.js')).default
  const { useTarotAtelier } = await vite.ssrLoadModule('/src/composables/useTarotAtelier.js')
  return { data, api, useTarotAtelier, close: () => vite.close() }
}

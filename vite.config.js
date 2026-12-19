import { gzipSync } from 'node:zlib'
import { defineConfig } from 'vite'
import { viteSingleFile } from 'vite-plugin-singlefile'

// Rapier's compatibility build embeds the entire physics binary as base64.
// Pass its initializer a compressed stream without changing the Node build.
function packPhysics(standalone) {
  return {
    name: 'pack-rapier',
    apply: 'build',
    transform(code, id) {
      if (!id.endsWith('/rapier3d-compat/dist/rapier.mjs')) return
      const embedded = /\w+\.toByteArray\("(AGFzbQ[A-Za-z0-9+/=]+)"\)\.buffer/
      const match = code.match(embedded)
      if (!match) return this.warn('Unrecognized Rapier bundle, skipping compression')
      const source = gzipSync(Buffer.from(match[1], 'base64'), { level: 9 })
      const url = standalone
        ? JSON.stringify('data:application/gzip;base64,' + source.toString('base64'))
        : 'import.meta.ROLLUP_FILE_URL_' + this.emitFile({ type: 'asset', name: 'physics.bin', source })
      return code.replace(embedded, `fetch(${url}).then(response =>
        new Response(response.body.pipeThrough(new DecompressionStream('gzip')), {
          headers: { 'Content-Type': 'application/wasm' }
        }))`)
    },
  }
}

export default defineConfig(({ mode }) => {
  const standalone = mode === 'standalone'
  return {
    base: './',
    publicDir: standalone ? false : 'public',
    plugins: [packPhysics(standalone), standalone && viteSingleFile()],
  }
})

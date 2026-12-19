// Collect GPU queries without waiting for the current frame. CPU submission
// time is kept separate, including when hardware timing is unavailable.
export class RenderProfile {
  constructor(renderer) {
    this.gl = renderer.getContext()
    this.ext = this.gl.getExtension('EXT_disjoint_timer_query_webgl2')
    this.info = renderer.info
    this.info.autoReset = false
    this.pending = []
    this.gpu = {}
    this.cpu = {}
    this.frame = 0
  }
  begin() {
    const { gl, ext, pending } = this
    this.info.reset()
    this.frame++
    if (!ext) return
    const disjoint = gl.getParameter(ext.GPU_DISJOINT_EXT)
    if (disjoint) this.gpu = {}
    while (pending.length) {
      const { query, name } = pending[0]
      if (!disjoint && !gl.getQueryParameter(query, gl.QUERY_RESULT_AVAILABLE)) break
      if (!disjoint) {
        const ms = gl.getQueryParameter(query, gl.QUERY_RESULT) / 1e6
        this.gpu[name] = smooth(this.gpu[name], ms)
      }
      gl.deleteQuery(query)
      pending.shift()
    }
  }
  start(name) {
    const { gl, ext } = this
    this.name = name
    if (ext && this.pending.length < 24 && this.frame % 4 === 1) {
      this.query = gl.createQuery()
      if (this.query) gl.beginQuery(ext.TIME_ELAPSED_EXT, this.query)
    }
    this.started = performance.now()
  }
  end() {
    const { name, query } = this
    this.cpu[name] = smooth(this.cpu[name], performance.now() - this.started)
    if (query) {
      this.gl.endQuery(this.ext.TIME_ELAPSED_EXT)
      this.pending.push({ name, query })
      this.query = null
    }
  }
  report() {
    const { calls, triangles } = this.info.render
    const gpu = Object.keys(this.gpu).length > 0
    const samples = gpu ? this.gpu : this.cpu
    const parts = Object.entries(samples).map(([name, ms]) => name + ' ' + ms.toFixed(2))
    return (
      calls +
      ' draws · ' +
      Math.round(triangles / 1000) +
      'k triangles\n' +
      (gpu ? 'GPU' : 'CPU submit') +
      ' ms · ' +
      parts.join(' · ')
    )
  }
}
function smooth(previous, sample) {
  return previous == null ? sample : previous * 0.84 + sample * 0.16
}

export class SteeringPad {
  start(e) {
    this.id = e.pointerId
    this.x = e.clientX
    this.time = e.timeStamp
  }
  move(e, width) {
    if (e.pointerId !== this.id) return 0
    const dx = e.clientX - this.x
    const dt = Math.max(4, e.timeStamp - this.time)
    this.start(e)
    // Fine corrections track the thumb. A fast, short sweep can cross the board.
    const speed = Math.min(1, Math.abs(dx) / dt)
    const gain = 0.88 + (width / 190 - 0.88) * speed * speed * (3 - 2 * speed)
    return (dx * gain) / width
  }
  end(id) {
    if (id === this.id) this.id = null
  }
}

export class ViewGesture {
  points = new Map()
  start(e) {
    if (this.points.size < 2) this.points.set(e.pointerId, { x: e.clientX, y: e.clientY })
  }
  move(e) {
    const point = this.points.get(e.pointerId)
    if (!point) return
    const dx = e.clientX - point.x
    const dy = e.clientY - point.y
    const [a, b] = this.points.values()
    const span = () => Math.max(12, Math.hypot(a.x - b.x, a.y - b.y))
    const before = b && span()
    point.x = e.clientX
    point.y = e.clientY
    if (b) return [dx / 2, dy / 2, span() / before, true]
    return [dx, dy, 1, e.buttons === 2 || e.shiftKey]
  }
}

// Horizontal coordinates for controls and shots are measured across the viewport.
// Recover the point on the board at each depth using the gameplay camera.
export class BoardProjection {
  constructor(width) {
    this.center = width / 2
    this.distance = Math.max(1540, width * 1.08)
    this.tilt = width < 850 ? 0.46 : 0.785
    this.span = 0.972
    this.sin = Math.sin(this.tilt)
    this.cos = Math.cos(this.tilt)
  }
  scale(y, z) {
    return this.span * (1 + ((460 - y) * this.sin + (43 - z) * this.cos) / this.distance)
  }
  worldX(x, y, z) {
    return this.center + (x - this.center) * this.scale(y, z)
  }
  screenX(x, y, z) {
    return this.center + (x - this.center) / this.scale(y, z)
  }
  slope(x) {
    return (-(x - this.center) * this.span * this.sin) / this.distance
  }
}

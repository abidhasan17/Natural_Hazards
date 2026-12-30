// Perspective view for the line-drawn scenes. Meters; x along the tornado's way, y to its left, z up.

export class Camera {
  constructor() { this.eye = [0, 0, 10]; this.look = [0, 0, 0]; this.fov = 52; }
  aim(W, H) {
    const [ex, ey, ez] = this.eye, d = [this.look[0] - ex, this.look[1] - ey, this.look[2] - ez], n = Math.hypot(...d); this.f = d.map(v => v / n);
    const h = Math.hypot(this.f[0], this.f[1]); this.r = [this.f[1] / h, -this.f[0] / h, 0];
    this.u = [this.r[1] * this.f[2], -this.r[0] * this.f[2], this.r[0] * this.f[1] - this.r[1] * this.f[0]];
    this.k = H / 2 / Math.tan(this.fov * Math.PI / 360); this.cx = W / 2; this.cy = H / 2; this.W = W; this.H = H;
  }
  /** Fills o with [screen x, screen y, depth]. Depth under 0.5 m means behind the eye. */
  put(x, y, z, o) {
    const a = x - this.eye[0], b = y - this.eye[1], c = z - this.eye[2], d = a * this.f[0] + b * this.f[1] + c * this.f[2], q = this.k / Math.max(d, 0.5);
    o[0] = this.cx + (a * this.r[0] + b * this.r[1]) * q; o[1] = this.cy - (a * this.u[0] + b * this.u[1] + c * this.u[2]) * q; o[2] = d; return o;
  }
  get horizon() { return this.cy + this.k * this.f[2] / Math.hypot(this.f[0], this.f[1]); }
}

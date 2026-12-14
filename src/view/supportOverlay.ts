import { BufferAttribute, BufferGeometry, Color, LineBasicMaterial, LineSegments } from 'three';
import type { V3 } from '../geometry/vec';
import type { Balance } from '../pose/support';

/** 只画辅助线，和骨骼一样留在 overlay 里，不进入模型或导出。 */
export class SupportOverlay {
  readonly root = new LineSegments(new BufferGeometry(), new LineBasicMaterial({
    vertexColors: true, depthWrite: false, depthTest: false, transparent: true, opacity: 0.95,
  }));

  constructor() {
    this.root.visible = false;
    this.root.frustumCulled = false;
    this.root.renderOrder = 100;
  }

  show(b: Balance | null) {
    this.root.visible = !!b;
    if (!b) return;
    const needed = 64 + b.hull.length * 2 + b.contacts.length * 4;
    if ((this.root.geometry.getAttribute('position')?.count ?? 0) < needed) {
      this.root.geometry.dispose();
      this.root.geometry = new BufferGeometry();
      for (const key of ['position', 'color'])
        this.root.geometry.setAttribute(key, new BufferAttribute(new Float32Array(needed * 6), 3));
    }
    const g = this.root.geometry, pos = g.getAttribute('position'), colors = g.getAttribute('color');
    let n = 0;
    function line(a: V3, z: V3, c: Color) {
      for (const p of [a, z]) {
        pos.setXYZ(n, ...p);
        colors.setXYZ(n++, c.r, c.g, c.b);
      }
    }
    function mark([x, y, z]: V3, size: number, color: Color) {
      line([x - size, y, z], [x + size, y, z], color);
      line([x, y, z - size], [x, y, z + size], color);
    }
    const orange = new Color(0xff9700), blue = new Color(0x2299ff);
    const color = new Color(b.margin !== null && b.margin >= 0 ? 0x13cb80 : 0xff4059);
    const [x, y, z] = b.center, r = 0.04 * b.scale;
    const level = b.contacts.length ? Math.min(...b.contacts.map((p) => p.at[1])) : b.floor;
    const projection: V3 = [x, level, z];
    line(b.center, projection, orange);
    mark(projection, r, color);
    mark(b.center, r, orange);
    const point = (a: number): V3 => [x + r * Math.cos(a), y + r * Math.sin(a), z];
    for (let i = 0; i < 20; i++) line(point(i * Math.PI / 10), point((i + 1) * Math.PI / 10), orange);
    for (const p of b.contacts) mark(p.at, r / 4, blue);
    b.hull.forEach((p, i, h) => line([p[0], level, p[2]], [h[(i + 1) % h.length][0], level, h[(i + 1) % h.length][2]], color));
    g.setDrawRange(0, n);
    pos.needsUpdate = colors.needsUpdate = true;
  }
}

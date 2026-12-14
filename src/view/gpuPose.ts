/** 拖动融合白模时只上传骨骼动作。原网格留给松手后的精确计算、点选和导出。 */
import * as THREE from 'three';
import { writeDualPalette } from '../character/pose';
import type { Correction } from '../rig/poseCorrect';

// 和 character/pose.ts 使用相同的对偶四元数混合规则。阴影和正面用同一个顶点变换。
const vertex = `
uniform highp sampler2D posePalette;
uniform highp sampler2D poseRelief;
uniform bool poseCorrect;
attribute vec3 restPoint;
attribute vec3 restDirection;
attribute vec4 poseBones;
attribute vec4 poseWeights;

vec3 poseTurn(vec4 q, vec3 p) {
  return p + 2.0 * cross(q.xyz, cross(q.xyz, p) + q.w * p);
}
// 与 rig/poseCorrect.ts 的 reliefAt 对齐。xyz 是起伏的梯度，w 是高度。
vec4 poseBumps(vec3 p, vec3 range) {
  vec4 sum = vec4(0.0);
  int end = int(range.x + range.y);
  for (int row = int(range.x); row < end; row++) {
    vec4 center = texelFetch(poseRelief, ivec2(0, row), 0);
    vec4 axis = texelFetch(poseRelief, ivec2(1, row), 0);
    float axial = texelFetch(poseRelief, ivec2(2, row), 0).x;
    vec3 delta = p - center.xyz;
    float t = dot(delta, axis.xyz);
    float q = 1.0 - dot(delta, delta) * axis.w - t * t * axial;
    if (q <= 0.0) continue;
    sum += center.w * q * q * vec4(-6.0 * (delta * axis.w + axis.xyz * t * axial), q);
  }
  if (range.z > 0.0) {
    float r = sum.w / range.z;
    float k = inversesqrt(1.0 + r * r);
    sum.xyz *= k * k * k;
    sum.w *= k;
  }
  return sum;
}
void poseAdjust(inout vec3 p, inout vec3 n) {
  // 每根骨骼那一行剩余的两列存辅助骨，和 twistPoint 共用同一个权重曲线。
  for (int i = 0; i < 4; i++) {
    if (poseWeights[i] == 0.0) continue;
    int j = int(poseBones[i]);
    vec4 head = texelFetch(poseRelief, ivec2(1, j), 0);
    if (head.w <= 0.0) continue;
    vec4 axis = texelFetch(poseRelief, ivec2(2, j), 0);
    vec3 v = (p - head.xyz) / head.w;
    float u = dot(v, axis.xyz);
    if (u <= 0.0 || u >= 1.0) continue;
    float w = 4.0 * u * (1.0 - u);
    float a = axis.w * poseWeights[i] * w * w * (1.0 - smoothstep(0.09, 0.25, dot(v, v) - u*u));
    vec4 q = vec4(axis.xyz * sin(a * 0.5), cos(a * 0.5));
    p = head.xyz + poseTurn(q, p - head.xyz);
    n = poseTurn(q, n);
  }
  vec4 sum = vec4(0.0), last = vec4(0.0);
  float previous = -1.0;
  for (int i = 0; i < 4; i++) {
    if (poseWeights[i] == 0.0) continue;
    vec3 span = texelFetch(poseRelief, ivec2(0, int(poseBones[i])), 0).xyz;
    if (span.y == 0.0) continue;
    if (previous != span.x) {
      last = poseBumps(p, span);
      previous = span.x;
    }
    sum += poseWeights[i] * last;
  }
  p += n * sum.w;
  n = n * (1.0 + dot(sum.xyz, n)) - sum.xyz;
}
void poseVertex(out vec3 p, out vec3 n) {
  vec4 first = vec4(0.0), r = vec4(0.0), e = vec4(0.0);
  bool found = false;
  for (int i = 0; i < 4; i++) {
    float w = poseWeights[i];
    if (w == 0.0) continue;
    int j = int(poseBones[i]);
    vec4 q = texelFetch(posePalette, ivec2(0, j), 0);
    if (!found) { first = q; found = true; }
    else if (dot(first, q) < 0.0) w = -w;
    r += w * q;
    e += w * texelFetch(posePalette, ivec2(1, j), 0);
  }
  float len = length(r);
  if (len == 0.0) { p = restPoint; n = restDirection; return; }
  r /= len;
  e /= len;
  p = poseTurn(r, restPoint) + 2.0 * (r.w * e.xyz - e.w * r.xyz + cross(r.xyz, e.xyz));
  n = poseTurn(r, restDirection);
  float size = length(n);
  if (size > 0.0) n /= size;
  if (poseCorrect) poseAdjust(p, n);
}
`;

function patch(material: THREE.Material, palette: THREE.DataTexture, relief: THREE.DataTexture, enabled: { value: boolean }) {
  material.customProgramCacheKey = () => 'pose-dual-2';
  material.onBeforeCompile = (shader) => {
    shader.uniforms.posePalette = { value: palette };
    shader.uniforms.poseRelief = { value: relief };
    shader.uniforms.poseCorrect = enabled;
    shader.vertexShader = vertex + shader.vertexShader
      .replace('void main() {', 'void main() { vec3 poseP, poseN; poseVertex(poseP, poseN);')
      .replace('#include <beginnormal_vertex>', 'vec3 objectNormal = poseN;')
      .replace('#include <begin_vertex>', 'vec3 transformed = poseP;');
  };
}

/** 只在第一次拖动时准备额外的顶点属性，随原网格一同释放。 */
export function prepareGpuPose(
  mesh: THREE.Mesh<THREE.BufferGeometry, THREE.Material>, position: Float32Array, normal: Float32Array,
  joints: ArrayLike<number>, weights: ArrayLike<number>, bones: number,
) {
  const geometry = mesh.geometry;
  const original = mesh.material, depth = mesh.customDepthMaterial, cull = mesh.frustumCulled;
  const clay = original.clone();
  const shadow = new THREE.MeshDepthMaterial({ depthPacking: THREE.RGBADepthPacking });
  const data = new Float32Array(bones * 8);
  const palette = new THREE.DataTexture(data, 2, bones, THREE.RGBAFormat, THREE.FloatType);
  // 前面每根骨骼一行，指向后面共用的一组起伏。极大的多肢体超出容量时交回 CPU。
  const rows = Math.min(2048, bones * 3 + 32);
  const bumps = new Float32Array(rows * 12);
  const relief = new THREE.DataTexture(bumps, 3, rows, THREE.RGBAFormat, THREE.FloatType);
  relief.needsUpdate = true;
  const enabled = { value: false };
  patch(clay, palette, relief, enabled);
  patch(shadow, palette, relief, enabled);
  geometry.setAttribute('restPoint', new THREE.BufferAttribute(position, 3));
  geometry.setAttribute('restDirection', new THREE.BufferAttribute(normal, 3));
  geometry.setAttribute('poseBones', new THREE.BufferAttribute(joints instanceof Uint16Array ? joints : Uint16Array.from(joints), 4));
  geometry.setAttribute('poseWeights', new THREE.BufferAttribute(weights instanceof Float32Array ? weights : Float32Array.from(weights), 4));
  const stop = () => {
    if (mesh.material !== clay) return;
    mesh.material = original;
    mesh.customDepthMaterial = depth;
    mesh.frustumCulled = cull;
  };
  const dispose = () => {
    stop();
    geometry.removeEventListener('dispose', dispose);
    clay.dispose();
    shadow.dispose();
    palette.dispose();
    relief.dispose();
  };
  geometry.addEventListener('dispose', dispose);
  return {
    stop,
    draw(matrices: Float64Array, corrections: readonly Correction[] = []) {
      if (geometry !== mesh.geometry || matrices.length !== bones * 12) return false;
      enabled.value = corrections.length > 0;
      if (enabled.value) {
        bumps.fill(0, 0, bones * 12);
        let row = bones;
        for (const c of corrections) {
          if (row + c.relief.length > rows || c.relief.length > 64) return false;
          for (const b of c.bones) {
            bumps[b * 12] = row;
            bumps[b * 12 + 1] = c.relief.length;
            bumps[b * 12 + 2] = c.limit ?? 0;
          }
          for (const p of c.relief) {
            const offset = row++ * 12;
            bumps.set(p.center, offset);
            bumps[offset + 3] = p.amount;
            bumps.set(p.axis, offset + 4);
            bumps[offset + 7] = p.radial;
            bumps[offset + 8] = p.axial;
          }
          for (const t of c.twists ?? []) {
            const offset = t.parent * 12;
            bumps.set(t.head, offset + 4);
            bumps[offset + 7] = t.length;
            bumps.set(t.axis, offset + 8);
            bumps[offset + 11] = t.angle;
          }
        }
        relief.needsUpdate = true;
      }
      writeDualPalette(matrices, data);
      palette.needsUpdate = true;
      mesh.material = clay;
      mesh.customDepthMaterial = shadow;
      // 只在拖动期间跳过视锥裁剪。原包围盒可能框不住刚移出去的手脚。
      mesh.frustumCulled = false;
      return true;
    },
  };
}

import { describe, expect, it } from 'vitest';
import { type Part, worldTransforms } from '../src/geometry/figure';
import { buildFigure } from '../src/geometry/layout';
import { setOverride } from '../src/model/overrides';
import { type Join, defaultSpec, normalizeSpec } from '../src/model/spec';
import { compileField, fieldAt } from '../src/sdf/field';
import { meshField } from '../src/sdf/surfaceNets';
import { compilePosedField } from '../src/sdf/posedField';
import { buildSkeleton } from '../src/rig/skeleton';
import { forward, makeRig, poseMatrices, restState } from '../src/pose/rig';
import { useAnimeBody } from './animeBody';

/** 两条平行的圆棒，半径 3 cm，关节在 y=0。沿着它们的中间量接缝。 */
function rod(name: string, type: Part['type'], x: number, join?: Join): Part {
  return {
    name, type, join, pos: [x, 0, 0], side: 0, quat: [0, 0, 0, 1], material: 'clay',
    prims: [{ kind: 'cone', name, a: [0, 0, 0], b: [0, 0.48, 0], ra: 0.03, rb: 0.03 }],
  };
}
const options = { blend: 0.03, minRadius: 0.006 };
const field = (...parts: Part[]) => compileField({ parts, scale: 1 }, options);

describe('智能融合', () => {
  it('旧配置保留原来的融合，新建开启；单独接法随存档和镜像保留', () => {
    const spec = defaultSpec();
    const { smartFusion, ...old } = spec;
    expect(smartFusion).toBe(true);
    const restored = normalizeSpec(old);
    expect(restored.smartFusion).toBe(false);
    expect(buildFigure(restored).parts.some((p) => p.join)).toBe(false);
    const next = setOverride(spec, 'Arm_01_L', { join: 'gap' }, true);
    const saved = normalizeSpec(JSON.parse(JSON.stringify(next)));
    const arms = buildFigure(saved).parts.filter((p) => p.type === 'arm');
    expect(arms.map((p) => p.join)).toEqual(['gap', 'gap']);
    expect(setOverride(saved, 'Arm_01_L', { join: 'auto' }, true).overrides).toEqual({});
    expect(normalizeSpec({ overrides: { Tail_01: { join: 'unknown' } } }).overrides).toEqual({});
  });

  it('肩头接上，前臂保留原来的间隙；全段融合可恢复远端圆角', () => {
    const body = rod('Torso', 'torso', -0.033);
    const arm = rod('Arm', 'arm', 0.033, 'auto');
    const smart = field(body, arm);
    const full = field(body, { ...arm, join: 'full' });
    expect(fieldAt(smart, 0, 0.03, 0)).toBeLessThan(fieldAt(full, 0, 0.03, 0));
    expect(fieldAt(smart, 0, 0.35, 0)).toBeGreaterThan(0);
    expect(fieldAt(full, 0, 0.35, 0)).toBeLessThan(0);
  });

  it('新建角色用中间版柔性融合，旧存档不强开，导入时保留设置并限制百分比', () => {
    const spec = defaultSpec();
    expect(spec.headContact).toEqual({ enabled: true, softness: 90, contour: 25, groove: 0 });
    expect(normalizeSpec({}).headContact).toEqual(spec.headContact);
    expect(normalizeSpec({ version: spec.version }).headContact.enabled).toBe(false);
    expect(normalizeSpec({ ...spec, headContact: { ...spec.headContact, enabled: false } }).headContact.enabled).toBe(false);
    const settings = { enabled: true, softness: 90, contour: 25, groove: 85 };
    expect(normalizeSpec(JSON.parse(JSON.stringify({ ...spec, headContact: settings }))).headContact).toEqual(settings);
    expect(normalizeSpec({ headContact: { enabled: 1, softness: -5, contour: 150, groove: NaN } }).headContact)
      .toEqual({ enabled: false, softness: 0, contour: 100, groove: spec.headContact.groove });
  });

  it('柔和度增加填充，保留轮廓和浅沟收回填充，最深也不切开相交的两颗头', () => {
    const left = rod('A', 'head', -0.024, 'auto');
    const right = rod('B', 'head', 0.024, 'auto');
    const at = (softness: number, contour: number, groove: number) => {
      const headContact = { enabled: true, softness, contour, groove };
      return field({ ...left, headContact }, { ...right, headContact });
    };
    const original = field(left, right);
    const soft = at(100, 0, 0);
    const deep = at(100, 0, 100);
    const center = (f: ReturnType<typeof field>) => fieldAt(f, 0, 0.3, 0);
    expect(center(soft)).toBeLessThan(center(at(50, 0, 0)));
    expect(center(soft)).toBeLessThan(center(at(100, 100, 0)));
    expect(center(soft)).toBeLessThan(center(deep));
    expect(center(at(0, 0, 0))).toBeCloseTo(center(original), 9);
    expect(meshField(deep, 0.006).info.components).toBe(1);
    for (let i = -40; i <= 40; i++) {
      const x = i / 1000;
      expect(fieldAt(deep, x, 0.3, 0)).toBeLessThanOrEqual(fieldAt(original, x, 0.3, 0) + 1e-9);
      expect(fieldAt(deep, x, 0.3, 0)).toBeCloseTo(fieldAt(deep, -x, 0.3, 0), 9);
    }
    expect(fieldAt(soft, 0.054, 0.3, 0)).toBeCloseTo(fieldAt(original, 0.054, 0.3, 0), 9);
  });

  it('默认柔性融合不挪头，尊重手动接法、单头多脸和智能融合总开关', () => {
    useAnimeBody();
    for (const bodyStyle of ['mannequin', 'anime'] as const) {
      const spec = defaultSpec();
      spec.bodyStyle = bodyStyle;
      spec.counts.heads = 2;
      const before = buildFigure({ ...spec, headContact: { ...spec.headContact, enabled: false } });
      const after = buildFigure(spec);
      expect(after.parts.filter((p) => p.headContact)).toHaveLength(2);
      expect(worldTransforms(after)).toEqual(worldTransforms(before));
      const heads = after.parts.filter((p) => p.type === 'head');
      const headParts = heads.map((p) => ({ ...p, parent: undefined, ...worldTransforms(after).get(p.name)! }));
      const current = compileField({ parts: headParts, scale: 1 }, { ...options, blend: spec.blend });
      const middle = compileField({ parts: headParts, scale: 1 }, { ...options, blend: 0.035 });
      const rig = makeRig(buildSkeleton(after).bones);
      const matrices = poseMatrices(rig, forward(rig, restState(rig)));
      const posed = compilePosedField(after, options, matrices);
      const [, y, z] = worldTransforms(after).get('Head_01')!.pos;
      for (const dx of [0, 0.006, 0.015]) for (const dy of [-0.04, 0, 0.04]) {
        expect(fieldAt(current, dx, y + dy, z)).toBeCloseTo(fieldAt(middle, dx, y + dy, z), 8);
      }
      expect(posed.joints?.filter((j) => j?.contact)).toHaveLength(2);
      expect(fieldAt(posed, 0, y, z)).toBeLessThan(0);
      for (const other of [
        setOverride(spec, 'Head_01', { join: 'gap' }),
        { ...spec, blend: 0 },
        { ...spec, headContact: { ...spec.headContact, softness: 0 } },
        { ...spec, smartFusion: false },
        { ...spec, headLayout: 'faces' as const },
      ]) expect(buildFigure(other).parts.some((p) => p.headContact)).toBe(false);
    }
  });

  it('后并入的胸部不会重新把远端粘住', () => {
    const chest = rod('Chest', 'chest', -0.032);
    const arm = rod('Arm', 'arm', 0.032, 'auto');
    expect(fieldAt(field(arm, chest), 0, 0.4, 0)).toBeGreaterThan(0);
    expect(fieldAt(field({ ...arm, join: 'full' }, chest), 0, 0.4, 0)).toBeLessThan(0);
  });

  it('同类的浅接触可分开，整条肢体内部的基本体不互切，不能切掉第三方', () => {
    const a = rod('A', 'arm', -0.029, 'auto');
    const b = rod('B', 'arm', 0.029, 'auto');
    const at = (...p: Part[]) => fieldAt(field(...p), 0, 0.32, 0);
    expect(at(a, b)).toBeGreaterThan(0);
    expect(at(b, a)).toBeCloseTo(at(a, b), 9);
    expect(at({ ...a, join: 'gap' }, b)).toBeGreaterThan(at(a, b));
    expect(at({ ...a, join: 'root' }, { ...b, join: 'root' })).toBeLessThan(0);
    expect(at(a, b, rod('Ear', 'ear', 0))).toBeLessThan(-0.025);
    expect(at({ ...a, prims: [...a.prims, { kind: 'cone', name: 'Muscle', a: [0.058, 0, 0], b: [0.058, 0.48, 0], ra: 0.03, rb: 0.03 }] })).toBeLessThan(0);
    expect(at(a, rod('C', 'arm', -0.01, 'auto'))).toBeLessThan(0);
  });

  it('头默认允许穿插，单独指定加强留缝才分开，颈部仍然接上', () => {
    const a = rod('A', 'head', -0.024, 'auto');
    const b = rod('B', 'head', 0.024, 'auto');
    const gap: Part = { ...a, join: 'gap' };
    expect(meshField(field(a, b), 0.006).info.components).toBe(1);
    expect(meshField(field(gap, b), 0.006).info.components).toBe(2);
    expect(fieldAt(field(gap, b, rod('Neck', 'neck', 0)), 0, 0.03, 0)).toBeLessThan(0);
    expect(fieldAt(field(gap, { ...b, join: 'full' }), 0, 0.32, 0)).toBeLessThan(0);
  });

  it('两套素体关闭柔性融合时，双头的摆位和中间轮廓都与原版一致', () => {
    useAnimeBody();
    for (const bodyStyle of ['mannequin', 'anime'] as const) {
      const spec = defaultSpec();
      spec.counts.heads = 2;
      spec.headContact.enabled = false;
      const original = buildFigure({ ...spec, bodyStyle, smartFusion: false });
      const smart = buildFigure({ ...spec, bodyStyle, smartFusion: true });
      const before = worldTransforms(original);
      const after = worldTransforms(smart);
      for (const name of ['Neck_01', 'Neck_02', 'Head_01', 'Head_02']) expect(after.get(name)).toEqual(before.get(name));
      const a = compileField(original, options);
      const b = compileField(smart, options);
      const [, y, z] = before.get('Head_01')!.pos;
      expect(fieldAt(b, 0, y, z)).toBeLessThan(0);
      for (const x of [-0.01, 0, 0.01]) for (const dy of [-0.04, 0, 0.04]) for (const dz of [-0.03, 0, 0.03]) {
        expect(fieldAt(b, x, y + dy, z + dz)).toBeCloseTo(fieldAt(a, x, y + dy, z + dz), 8);
      }
    }
  });

  it('手动加强留缝时缝从中间向两端逐渐张开，两边对称，离开接触区保持原形', () => {
    const head = (name: string, x: number): Part => ({
      ...rod(name, 'head', x, 'auto'),
      prims: [{ kind: 'ellipsoid', name, center: [0, 0, 0], radii: [0.08, 0.08, 0.08] }],
    });
    const left = head('A', -0.075);
    const right = head('B', 0.075);
    const both = field({ ...left, join: 'gap' }, right);
    // 从中线往头内找零点，量出半条缝的宽度。
    const halfGap = (y: number, side = 1) => {
      let lo = 0, hi = 0.04;
      for (let i = 0; i < 16; i++) {
        const x = (lo + hi) / 2;
        if (fieldAt(both, side * x, y, 0) > 0) lo = x;
        else hi = x;
      }
      return lo;
    };
    expect(halfGap(0)).toBeGreaterThan(0.004);
    expect(halfGap(0.025)).toBeGreaterThan(halfGap(0) + 0.0005);
    expect(halfGap(0.04)).toBeGreaterThan(halfGap(0.025) + 0.001);
    expect(halfGap(0.025, -1)).toBeCloseTo(halfGap(0.025), 6);
    expect(fieldAt(both, 0.075, 0.08, 0)).toBeCloseTo(fieldAt(field(right), 0.075, 0.08, 0), 9);
  });

  it('同一片肩膀挤进第二条手臂时，根部圆角收窄，第一条仍接在身上', () => {
    const body = rod('Torso', 'torso', -0.031);
    const a = rod('A', 'arm', 0.031, 'auto');
    const b = rod('B', 'arm', 0.078, 'auto');
    const alone = fieldAt(field(body, a), 0, 0.03, 0);
    const crowded = fieldAt(field(body, a, b), 0, 0.03, 0);
    expect(crowded).toBeGreaterThan(alone);
    expect(crowded).toBeLessThan(0);
  });

  it('两套素体都能跟着姿势平移接缝，额外的脸不当独立头处理', () => {
    useAnimeBody();
    for (const bodyStyle of ['mannequin', 'anime'] as const) {
      const spec = defaultSpec();
      spec.bodyStyle = bodyStyle;
      spec.counts.armPairs = 2;
      spec.headLayout = 'faces';
      spec.counts.heads = 2;
      const figure = { parts: buildFigure(spec).parts, scale: 1 };
      expect(figure.parts.filter((p) => p.type === 'head' && p.join)).toHaveLength(1);
      expect(figure.parts.filter((p) => p.type === 'arm' && p.join)).toHaveLength(4);
      const rig = makeRig(buildSkeleton(figure).bones);
      const matrices = poseMatrices(rig, forward(rig, restState(rig)));
      const before = compilePosedField(figure, options, matrices);
      for (let i = 9; i < matrices.length; i += 12) matrices[i] += 0.23;
      const moved = compilePosedField(figure, options, matrices);
      const arm = before.joints!.findIndex((j) => j?.type === 'arm');
      expect(arm).toBeGreaterThanOrEqual(0);
      expect(moved.root[arm * 6] - before.root[arm * 6]).toBeCloseTo(0.23, 6);
    }
  });
});

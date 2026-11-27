/* 找面.js — 只按真实几何找最小面
 *
 * 不信任 GeoJSON 里的 LineString/Polygon 分组，也不使用屏幕像素吸附：
 * 把一层里的所有环、开线拆成线段，线段在真实交点和落在段上的端点处打断，
 * 去重后建成平面图；按邻边角度顺序遍历有向半边，取正面积（CCW）的面环。
 * 点击时在这些面环中取“包含该点且面积最小”的一个。
 *
 * 模型坐标原点与尺度都由调用方传入；容差只按模型范围取 1e-9，不随视图缩放变化。
 */
window.找面模块 = (function () {
  'use strict';

  const 缓存 = new WeakMap();

  function 有限(p) {
    return Array.isArray(p) && Number.isFinite(p[0]) && Number.isFinite(p[1]);
  }

  function 叉(a, b) { return a[0] * b[1] - a[1] * b[0]; }
  function 减(a, b) { return [a[0] - b[0], a[1] - b[1]]; }
  function 加(a, b) { return [a[0] + b[0], a[1] + b[1]]; }
  function 乘(a, k) { return [a[0] * k, a[1] * k]; }
  function 长(a) { return Math.hypot(a[0], a[1]); }

  function 链们(模型) {
    const 出 = [];
    for (const 环 of 模型 && 模型.环 || []) if (Array.isArray(环) && 环.length >= 3) 出.push({ 点: 环, 闭合: true });
    for (const 线 of 模型 && 模型.开线 || []) if (Array.isArray(线) && 线.length >= 2) 出.push({ 点: 线, 闭合: false });
    return 出;
  }

  function 模型范围(模型) {
    let 小X = Infinity, 小Y = Infinity, 大X = -Infinity, 大Y = -Infinity;
    for (const c of 链们(模型)) {
      for (const p of c.点) {
        if (!有限(p)) continue;
        if (p[0] < 小X) 小X = p[0];
        if (p[0] > 大X) 大X = p[0];
        if (p[1] < 小Y) 小Y = p[1];
        if (p[1] > 大Y) 大Y = p[1];
      }
    }
    if (!Number.isFinite(小X)) return { 小X: 0, 小Y: 0, 大X: 0, 大Y: 0, 尺: 1 };
    return { 小X, 小Y, 大X, 大Y, 尺: Math.max(1e-12, 大X - 小X, 大Y - 小Y) };
  }

  // 便宜的指纹：链数、点数、坐标滚动校验和；模型原地修改也能发现
  function 指纹(模型) {
    let 码 = 2166136261;
    for (const c of 链们(模型)) {
      码 ^= c.点.length; 码 = Math.imul(码, 16777619);
      for (const p of c.点) {
        if (!有限(p)) continue;
        码 ^= (Math.round(p[0] * 1e7) | 0); 码 = Math.imul(码, 16777619);
        码 ^= (Math.round(p[1] * 1e7) | 0); 码 = Math.imul(码, 16777619);
      }
    }
    return 码 | 0;
  }

  function 建图(模型) {
    const 范围 = 模型范围(模型);
    const 容 = 范围.尺 * 1e-9;
    const 节点 = [];
    const 格 = new Map();

    function 取节点(p) {
      const gx = Math.round(p[0] / 容), gy = Math.round(p[1] / 容);
      let 近 = -1, 近距 = Infinity;
      for (let dx = -1; dx <= 1; dx++) for (let dy = -1; dy <= 1; dy++) {
        const 串 = (gx + dx) + ',' + (gy + dy);
        const 号 = 格.get(串);
        if (号 === undefined) continue;
        const d = Math.hypot(节点[号][0] - p[0], 节点[号][1] - p[1]);
        if (d < 近距) { 近距 = d; 近 = 号; }
      }
      if (近 >= 0 && 近距 <= 容 * 1.5) return 近;
      节点.push([p[0], p[1]]);
      格.set(gx + ',' + gy, 节点.length - 1);
      return 节点.length - 1;
    }

    const 段 = [];
    function 加段(a, b) {
      if (!有限(a) || !有限(b)) return;
      if (Math.hypot(a[0] - b[0], a[1] - b[1]) <= 容) return;
      段.push({
        a: [a[0], a[1]], b: [b[0], b[1]],
        断: [0, 1],
        小X: Math.min(a[0], b[0]), 大X: Math.max(a[0], b[0]),
        小Y: Math.min(a[1], b[1]), 大Y: Math.max(a[1], b[1]),
      });
    }
    for (const c of 链们(模型)) {
      const ps = c.点.filter(有限);
      for (let i = 0; i + 1 < ps.length; i++) 加段(ps[i], ps[i + 1]);
      if (c.闭合 && ps.length >= 3) 加段(ps[ps.length - 1], ps[0]);
    }
    if (!段.length) return { 节点: [], 边: [], 邻接: [], 范围 };

    function 加断(s, t) {
      if (!Number.isFinite(t)) return;
      if (t < 0 && t > -1e-9) t = 0;
      if (t > 1 && t < 1 + 1e-9) t = 1;
      if (t >= 0 && t <= 1) s.断.push(t);
    }

    function 求交(s1, s2) {
      const p = s1.a, r = 减(s1.b, s1.a);
      const q = s2.a, v = 减(s2.b, s2.a);
      const rl = 长(r), vl = 长(v);
      if (rl <= 容 || vl <= 容) return;
      const den = 叉(r, v);
      const qp = 减(q, p);
      const 容差 = 1e-12 * (rl * vl + 1);

      if (Math.abs(den) <= 容差) {
        // 平行；只有共线才处理重叠。把彼此落在对方内部的端点加入断点。
        if (Math.abs(叉(qp, r)) > 容 * rl) return;
        const 投影 = (pt, a, b) => {
          const ab = 减(b, a);
          const d = 叉(减(pt, a), ab);
          if (Math.abs(d) > 容 * Math.max(1, 长(ab))) return -1;
          const t = 叉(减(pt, a), ab) / (长(ab) * 长(ab));
          return t;
        };
        for (const pt of [s2.a, s2.b]) { const t = 投影(pt, s1.a, s1.b); if (t >= 0 && t <= 1) 加断(s1, t); }
        for (const pt of [s1.a, s1.b]) { const t = 投影(pt, s2.a, s2.b); if (t >= 0 && t <= 1) 加断(s2, t); }
        return;
      }

      const t = 叉(qp, v) / den;
      const u = 叉(qp, r) / den;
      const 容T = 容 / rl, 容U = 容 / vl;
      if (t >= -容T && t <= 1 + 容T && u >= -容U && u <= 1 + 容U) {
        加断(s1, Math.max(0, Math.min(1, t)));
        加断(s2, Math.max(0, Math.min(1, u)));
      }
    }

    // x 方向扫描，减少不必要的线段对
    const 序 = 段.map((_, i) => i).sort((i, j) => 段[i].小X - 段[j].小X);
    const 活 = [];
    for (const i of 序) {
      const s = 段[i];
      for (let k = 活.length - 1; k >= 0; k--) {
        const j = 活[k], o = 段[j];
        if (o.大X < s.小X - 容) { 活.splice(k, 1); continue; }
        if (o.小Y > s.大Y + 容 || o.大Y < s.小Y - 容) continue;
        求交(o, s);
      }
      活.push(i);
    }

    const 边 = [];
    const 边键 = new Map();
    function 加边(u, v) {
      if (u === v) return;
      const k = u < v ? (u + ':' + v) : (v + ':' + u);
      if (边键.has(k)) return;
      边键.set(k, 边.length);
      边.push([u, v]);
    }

    for (const s of 段) {
      const ts = s.断.filter((t) => t >= 0 && t <= 1).sort((a, b) => a - b);
      let 前 = 取节点(s.a);
      let 前T = 0;
      for (const t of ts) {
        if (t <= 前T + 1e-12) continue;
        const p = 加(s.a, 乘(减(s.b, s.a), t));
        const 后 = 取节点(p);
        if (后 !== 前) 加边(前, 后);
        前 = 后; 前T = t;
      }
      const 末 = 取节点(s.b);
      if (末 !== 前) 加边(前, 末);
    }

    const 邻接 = Array.from({ length: 节点.length }, () => []);
    for (let i = 0; i < 边.length; i++) {
      const [u, v] = 边[i];
      邻接[u].push({ 到: v, 边: i });
      邻接[v].push({ 到: u, 边: i });
    }
    for (let u = 0; u < 节点.length; u++) {
      const 原 = 节点[u];
      邻接[u].sort((A, B) => {
        const a = 节点[A.到], b = 节点[B.到];
        return Math.atan2(a[1] - 原[1], a[0] - 原[0]) - Math.atan2(b[1] - 原[1], b[0] - 原[0]);
      });
    }

    return { 节点, 边, 邻接, 范围, 容 };
  }

  function 环面积(环点) {
    let s = 0;
    for (let i = 0; i < 环点.length; i++) {
      const a = 环点[i], b = 环点[(i + 1) % 环点.length];
      s += a[0] * b[1] - b[0] * a[1];
    }
    return s / 2;
  }

  function 点在环内(p, 环) {
    let 内 = false;
    for (let i = 0, j = 环.length - 1; i < 环.length; j = i++) {
      const a = 环[i], b = 环[j];
      if ((a[1] > p[1]) !== (b[1] > p[1]) &&
          p[0] < (b[0] - a[0]) * (p[1] - a[1]) / (b[1] - a[1]) + a[0]) 内 = !内;
    }
    return 内;
  }

  function 取图(模型) {
    const 码 = 指纹(模型);
    const 旧 = 缓存.get(模型);
    if (旧 && 旧.码 === 码) return 旧.图;
    const 图 = 建图(模型);
    缓存.set(模型, { 码, 图 });
    return 图;
  }

  // 环内取一点：沿最长边向环内侧偏一点。负环是洞，内侧在边的右侧；
  // 正环是面的外边界，内侧在左侧。比直接取顶点平均更耐凹多边形。
  function 环内点(环, 尺) {
    const 面 = 环面积(环);
    const 符 = 面 > 0 ? 1 : -1;
    const 偏 = Math.max(1e-9, 尺) * 1e-7;
    let 最长 = -1, 长边 = null;
    for (let i = 0; i < 环.length; i++) {
      const a = 环[i], b = 环[(i + 1) % 环.length];
      const l = Math.hypot(b[0] - a[0], b[1] - a[1]);
      if (l > 最长) { 最长 = l; 长边 = [a, b]; }
    }
    if (长边 && 最长 > 偏) {
      const [a, b] = 长边;
      const nx = 符 > 0 ? -(b[1] - a[1]) / 最长 : (b[1] - a[1]) / 最长;
      const ny = 符 > 0 ? (b[0] - a[0]) / 最长 : -(b[0] - a[0]) / 最长;
      const p = [(a[0] + b[0]) / 2 + nx * 偏, (a[1] + b[1]) / 2 + ny * 偏];
      if (点在环内(p, 环)) return p;
    }
    let cx = 0, cy = 0;
    for (const p of 环) { cx += p[0]; cy += p[1]; }
    return [cx / 环.length, cy / 环.length];
  }

  function 面们(图) {
    if (图.面们) return 图.面们;
    const { 节点, 边, 邻接, 范围 } = 图;
    const 访问 = new Set();
    const 全 = [];
    for (let i = 0; i < 边.length; i++) {
      for (let 方 = 0; 方 < 2; 方++) {
        const u0 = 方 ? 边[i][1] : 边[i][0];
        const v0 = 方 ? 边[i][0] : 边[i][1];
        const 起键 = u0 + '>' + v0;
        if (访问.has(起键)) continue;
        const 号们 = [];
        let u = u0, v = v0, 步 = 0;
        while (步++ <= 边.length * 2 + 8) {
          const k = u + '>' + v;
          if (访问.has(k)) break;
          访问.add(k);
          号们.push(u);
          const ns = 邻接[v];
          let 反 = -1;
          for (let j = 0; j < ns.length; j++) if (ns[j].到 === u) { 反 = j; break; }
          if (反 < 0) break;
          const 下 = ns[(反 - 1 + ns.length) % ns.length];
          u = v; v = 下.到;
          if (u === u0 && v === v0) break;
        }
        if (u === u0 && v === v0 && 号们.length >= 3) {
          const 环 = 号们.map((号) => 节点[号]);
          const a = 环面积(环);
          if (Math.abs(a) > 范围.尺 * 范围.尺 * 1e-12) 全.push({ 环, 面积: a });
        }
      }
    }

    const 正 = 全.filter((f) => f.面积 > 0);
    const 负 = 全.filter((f) => f.面积 < 0);
    for (const f of 正) f.洞 = [];
    // 每个负环是某个面的洞：找「面积比洞大、且包含洞内一点」的最小正环。
    // 只挂直接外层——洞里的岛是另一个正环，不会被外层吞掉。
    const 面阈值 = 范围.尺 * 范围.尺 * 1e-12;
    for (const h of 负) {
      const 点 = 环内点(h.环, 范围.尺);
      const 洞面积 = -h.面积;
      let 最 = null;
      for (const f of 正) {
        if (f.面积 <= 洞面积 + 面阈值) continue;
        if (!点在环内(点, f.环)) continue;
        if (!最 || f.面积 < 最.面积) 最 = f;
      }
      if (最) 最.洞.push(h.环);
    }
    正.sort((a, b) => a.面积 - b.面积);
    图.面们 = 正;
    return 正;
  }

  function 在模型找面(模型, 点) {
    if (!模型 || !有限(点)) return null;
    const 图 = 取图(模型);
    const 面 = 面们(图);
    let 最 = null;
    for (const f of 面) {
      if (f.面积 >= (最 ? 最.面积 : Infinity)) continue;
      if (!点在环内(点, f.环)) continue;
      if (f.洞 && f.洞.some((h) => 点在环内(点, h))) continue;
      最 = f;
    }
    if (!最) return null;
    return {
      环: 最.环.map((p) => [p[0], p[1]]),
      洞: (最.洞 || []).map((h) => h.map((p) => [p[0], p[1]])),
      面积: 最.面积,
    };
  }

  return { 在模型找面, 取图, 建图, 面们, 点在环内, 环面积, 指纹 };
})();

/* 地图工具 · 地形计算 Worker（阶段 1/2/3 主计算线程）
 *
 * 在浏览器本地工作线程里完成：
 *   阶段 1：H3 res4 全量格网（格心/面积/邻接/邻距）、已有底面海陆/冰盖掩膜、
 *           折线截断+高斯核目标场、面内部离散 Laplace 调和场、合并 T/W；
 *   阶段 2：由 F 面核心与线约束划分板块、最小二乘软拟合欧拉运动、构造升降场 U₀；
 *   阶段 3：多尺度基岩起伏、线/面语义、5 轮抬升+简化水文侵蚀、冰盖厚度、海陆裁决与预览贴图。
 * 只从页面接收已转成世界经纬度的底面与地形约束；不访问网络、不访问服务器。
 */
importScripts('../vendor/h3-js.umd.js', './核心.js');
(function () {
  'use strict';
  const K = self.地图内核;
  const h3 = self.h3;
  const 阶段1模糊σkm = 45;
  const 阶段1模糊截断km = 110;
  const 阶段1模糊环数 = 5;
  const 阶段1桶度 = 5;
  const 地形高度下限 = -7000, 地形高度上限 = 7000;
  const 高度色带高 = [-6000, -4000, -2000, -200, 0, 50, 200, 500, 1000, 2000, 3500, 5000, Infinity];

  let 阶段1格网 = null;
  let 最后结果 = null;
  let 最后结果2 = null;
  let 最后结果3 = null;
  let 格网工人池 = null;
  let 格网工人池失败 = false;
  const 格网版本查询 = (self.location && self.location.search) ? self.location.search : '';

  function 终止格网工人池() {
    if (格网工人池) {
      for (const w of 格网工人池) {
        try { w.onmessage = null; w.onerror = null; w.terminate(); } catch (错) {}
      }
    }
    格网工人池 = null;
  }

  function 取格网工人池() {
    if (格网工人池) return 格网工人池;
    if (格网工人池失败 || typeof Worker === 'undefined') return null;
    const 核数 = (self.navigator && self.navigator.hardwareConcurrency) || 4;
    const 数 = Math.min(6, Math.max(1, 核数 - 1));
    if (数 <= 1) return null;
    try {
      const 址 = new URL('./地形格网Worker.js' + 格网版本查询, self.location.href);
      const 池 = [];
      for (let k = 0; k < 数; k++) 池.push(new Worker(址));
      格网工人池 = 池;
      return 池;
    } catch (错) {
      格网工人池失败 = true;
      return null;
    }
  }

  function 钳制(值) { return Math.max(地形高度下限, Math.min(地形高度上限, Number(值))); }
  function 带索引(值) {
    const v = Number(值);
    for (let i = 0; i < 高度色带高.length; i++) if (v < 高度色带高[i]) return i;
    return 高度色带高.length - 1;
  }
  function 进度(请求, 步骤, 进度值, 状态, 说明, 耗时) {
    self.postMessage({
      类型: '进度', 请求, 步骤,
      进度: Math.max(0, Math.min(1, 进度值)),
      状态, 说明: 说明 || '',
      耗时: 耗时 == null ? null : +Number(耗时).toFixed(1),
    });
  }

  // 等距圆柱贴图采样索引：1024×512 像素 → res4 格序号，Stage2/Stage3 共用缓存
  let 等距采样缓存 = null;
  function 取等距采样索引(格网, 宽, 高, 请求, 步骤) {
    if (等距采样缓存 && 等距采样缓存.格网 === 格网 && 等距采样缓存.宽 === 宽 && 等距采样缓存.高 === 高) return 等距采样缓存.数据;
    const 数据 = new Int32Array(宽 * 高);
    let 上次 = 0;
    for (let j = 0; j < 高; j++) {
      const lat = -90 + (j + 0.5) / 高 * 180;
      for (let i = 0; i < 宽; i++) {
        const lon = -180 + (i + 0.5) / 宽 * 360;
        let cid;
        try { cid = h3.latLngToCell(lat, lon, 4); } catch (错) { cid = null; }
        const idx = cid === null ? undefined : 格网.序号.get(cid);
        数据[j * 宽 + i] = idx === undefined ? -1 : idx;
      }
      if ((j & 31) === 31 && performance.now() - 上次 > 60) {
        上次 = performance.now();
        进度(请求, 步骤, 0.03 + 0.70 * (j + 1) / 高, '计算中', '构建等距采样索引 ' + (j + 1) + '/' + 高, null);
      }
    }
    等距采样缓存 = { 格网, 宽, 高, 数据 };
    return 数据;
  }

  /* ── 平滑曲线与有效高程（与页面同源） ── */
  function 弦长(a, b) { return Math.hypot(a[0] - b[0], a[1] - b[1], a[2] - b[2]); }

  function 线曲线段(点们, i, 采样数) {
    const n = Math.max(2, Math.round(采样数) || 2);
    const v1 = K.向量(点们[i][0], 点们[i][1]), v2 = K.向量(点们[i + 1][0], 点们[i + 1][1]);
    const v0 = i > 0 ? K.向量(点们[i - 1][0], 点们[i - 1][1]) : null;
    const v3 = i + 2 < 点们.length ? K.向量(点们[i + 2][0], 点们[i + 2][1]) : null;
    const d12 = 弦长(v1, v2);
    let m1, m2;
    if (v0) { const k = d12 / Math.max(1e-12, 弦长(v0, v1) + d12); m1 = [(v2[0] - v0[0]) * k, (v2[1] - v0[1]) * k, (v2[2] - v0[2]) * k]; }
    else m1 = [v2[0] - v1[0], v2[1] - v1[1], v2[2] - v1[2]];
    if (v3) { const k = d12 / Math.max(1e-12, d12 + 弦长(v2, v3)); m2 = [(v3[0] - v1[0]) * k, (v3[1] - v1[1]) * k, (v3[2] - v1[2]) * k]; }
    else m2 = [v2[0] - v1[0], v2[1] - v1[1], v2[2] - v1[2]];
    const 出 = [];
    for (let j = 0; j <= n; j++) {
      const u = j / n, u2 = u * u, u3 = u2 * u;
      const h00 = 2 * u3 - 3 * u2 + 1, h10 = u3 - 2 * u2 + u, h01 = -2 * u3 + 3 * u2, h11 = u3 - u2;
      const p = [
        v1[0] * h00 + m1[0] * h10 + v2[0] * h01 + m2[0] * h11,
        v1[1] * h00 + m1[1] * h10 + v2[1] * h01 + m2[1] * h11,
        v1[2] * h00 + m1[2] * h10 + v2[2] * h01 + m2[2] * h11,
      ];
      const 长 = Math.hypot(p[0], p[1], p[2]) || 1;
      const ll = K.经纬([p[0] / 长, p[1] / 长, p[2] / 长]);
      出.push([K.规范经度(ll[0]), ll[1]]);
    }
    return 出;
  }

  function 线弧长们(点们) {
    const s = [0];
    if (!点们 || 点们.length < 2) return s;
    for (let i = 0; i < 点们.length - 1; i++) {
      const 样 = 线曲线段(点们, i, 12);
      let d = 0;
      for (let k = 1; k < 样.length; k++) d += K.角距(样[k - 1], 样[k]);
      s.push(s[s.length - 1] + d);
    }
    return s;
  }

  function 线有效高程们(项) {
    const 点们 = 项 && Array.isArray(项.点) ? 项.点 : [];
    const 高们 = 项 && Array.isArray(项.高) ? 项.高 : [];
    const n = 点们.length;
    const 显式 = new Array(n).fill(false);
    const 值 = new Array(n).fill(0);
    const 锚 = [];
    for (let i = 0; i < n; i++) {
      const h = 高们[i];
      if (h !== null && h !== undefined && isFinite(Number(h))) { 显式[i] = true; 值[i] = 钳制(Number(h)); 锚.push(i); }
    }
    if (!锚.length) return { 值, 显式, 有锚: false, 锚 };
    if (锚.length === 1) { 值.fill(值[锚[0]]); return { 值, 显式, 有锚: true, 锚 }; }
    const s = 线弧长们(点们);
    const 首 = 锚[0], 末 = 锚[锚.length - 1];
    for (let i = 0; i <= 首; i++) 值[i] = 值[首];
    for (let i = 末; i < n; i++) 值[i] = 值[末];
    for (let j = 0; j < 锚.length - 1; j++) {
      const a = 锚[j], b = 锚[j + 1];
      const 跨 = s[b] - s[a], ha = 值[a], hb = 值[b];
      for (let i = a + 1; i < b; i++) {
        const t = 跨 > 1e-9 ? (s[i] - s[a]) / 跨 : (i - a) / (b - a);
        值[i] = ha + (hb - ha) * t;
      }
    }
    return { 值, 显式, 有锚: true, 锚 };
  }

  function 环曲线段(点们, i, 采样数) {
    const n = 点们.length;
    const j = (i + 1) % n, prev = (i - 1 + n) % n, next = (i + 2) % n;
    const nf = Math.max(2, Math.round(采样数) || 2);
    const v1 = K.向量(点们[i][0], 点们[i][1]), v2 = K.向量(点们[j][0], 点们[j][1]);
    const v0 = K.向量(点们[prev][0], 点们[prev][1]), v3 = K.向量(点们[next][0], 点们[next][1]);
    const d12 = 弦长(v1, v2);
    const k1 = d12 / Math.max(1e-12, 弦长(v0, v1) + d12);
    const k2 = d12 / Math.max(1e-12, d12 + 弦长(v2, v3));
    const m1 = [(v2[0] - v0[0]) * k1, (v2[1] - v0[1]) * k1, (v2[2] - v0[2]) * k1];
    const m2 = [(v3[0] - v1[0]) * k2, (v3[1] - v1[1]) * k2, (v3[2] - v1[2]) * k2];
    const 出 = [];
    for (let s = 0; s <= nf; s++) {
      const u = s / nf, u2 = u * u, u3 = u2 * u;
      const h00 = 2 * u3 - 3 * u2 + 1, h10 = u3 - 2 * u2 + u, h01 = -2 * u3 + 3 * u2, h11 = u3 - u2;
      const p = [
        v1[0] * h00 + m1[0] * h10 + v2[0] * h01 + m2[0] * h11,
        v1[1] * h00 + m1[1] * h10 + v2[1] * h01 + m2[1] * h11,
        v1[2] * h00 + m1[2] * h10 + v2[2] * h01 + m2[2] * h11,
      ];
      const 长 = Math.hypot(p[0], p[1], p[2]) || 1;
      const ll = K.经纬([p[0] / 长, p[1] / 长, p[2] / 长]);
      出.push([K.规范经度(ll[0]), ll[1]]);
    }
    return 出;
  }

  function 环弧长们(点们) {
    const n = 点们.length;
    const s = [0];
    let 总 = 0;
    for (let i = 0; i < n; i++) {
      const 样 = 环曲线段(点们, i, 12);
      let d = 0;
      for (let k = 1; k < 样.length; k++) d += K.角距(样[k - 1], 样[k]);
      总 += d;
      if (i < n - 1) s.push(总);
    }
    return { s, L: 总 };
  }

  function 面有效高程们(项) {
    const 点们 = 项 && Array.isArray(项.点) ? 项.点 : [];
    const 高们 = 项 && Array.isArray(项.高) ? 项.高 : [];
    const n = 点们.length;
    const 显式 = new Array(n).fill(false);
    const 值 = new Array(n).fill(0);
    const 锚 = [];
    for (let i = 0; i < n; i++) {
      const h = 高们[i];
      if (h !== null && h !== undefined && isFinite(Number(h))) { 显式[i] = true; 值[i] = 钳制(Number(h)); 锚.push(i); }
    }
    if (!锚.length) return { 值, 显式, 有锚: false, 锚 };
    if (锚.length === 1) { 值.fill(值[锚[0]]); return { 值, 显式, 有锚: true, 锚 }; }
    const { s, L } = 环弧长们(点们);
    for (let i = 0; i < n; i++) {
      if (显式[i]) continue;
      let 前 = -1, 后 = -1;
      for (let d = 1; d <= n; d++) { const j = (i - d + n) % n; if (显式[j]) { 前 = j; break; } }
      for (let d = 1; d <= n; d++) { const j = (i + d) % n; if (显式[j]) { 后 = j; break; } }
      if (前 < 0 || 后 < 0) continue;
      const 跨前到后 = (s[后] - s[前] + L) % L;
      const 跨前到点 = (s[i] - s[前] + L) % L;
      const t = 跨前到后 > 1e-9 ? Math.max(0, Math.min(1, 跨前到点 / 跨前到后)) : 0;
      值[i] = 值[前] + (值[后] - 值[前]) * t;
    }
    return { 值, 显式, 有锚: true, 锚 };
  }

  /* ── 格网 ── */
  function 心向值(格网, idx) { const k = idx * 3; return [格网.心向[k], 格网.心向[k + 1], 格网.心向[k + 2]]; }
  function 距离km(心向, i, j) {
    const a = i * 3, b = j * 3;
    const 点 = 心向[a] * 心向[b] + 心向[a + 1] * 心向[b + 1] + 心向[a + 2] * 心向[b + 2];
    return Math.acos(Math.max(-1, Math.min(1, 点))) * 6371.0088;
  }

  // 多核并行构建：把 288,122 个 res4 格按序号切片，交给本地子线程并行调用 h3-js；
  // 每个子线程返回自己的格心/面积/邻接，主计算线程合并后统一建桶与边距。
  // 子线程不可用或出错时自动退回单线程 构建格网()。
  async function 构建格网并行(请求) {
    const 池 = 取格网工人池();
    if (!池) return 构建格网(请求);
    const 格们 = [];
    for (const 根 of h3.getRes0Cells()) 格们.push(...h3.cellToChildren(根, 4));
    const N = 格们.length;
    const 序号 = new Map();
    for (let i = 0; i < N; i++) 序号.set(格们[i], i);
    const 心纬 = new Float32Array(N), 心经 = new Float32Array(N), 心向 = new Float32Array(N * 3);
    const 面积 = new Float32Array(N);
    const 邻接 = new Int32Array(N * 7);
    邻接.fill(-1);
    const 邻数 = new Uint8Array(N);
    const 块数 = Math.min(池.length, Math.ceil(N / 2401));
    const 每块 = Math.ceil(N / 块数);
    const 块进度 = new Float64Array(块数);
    let 完成数 = 0, 剩余 = 0;
    进度(请求, '格网', 0.02, '计算中', '启动 ' + 块数 + ' 个本地格网线程…', null);
    const 成功 = await new Promise((resolve) => {
      let 已结束 = false;
      const 收 = (ok) => { if (已结束) return; 已结束 = true; resolve(ok); };
      for (let k = 0; k < 块数; k++) {
        const 开始 = k * 每块, 结束 = Math.min(N, 开始 + 每块);
        if (开始 >= 结束) continue;
        剩余++;
        const w = 池[k];
        w.onmessage = (事件) => {
          if (已结束) return;
          const m = 事件.data || {};
          if (m.任务 !== k) return;
          if (m.类型 === '子进度') {
            块进度[k] = m.完成;
            let done = 完成数;
            for (let t = 0; t < 块数; t++) done += 块进度[t];
            进度(请求, '格网', 0.05 + 0.9 * Math.min(1, done / N), '计算中', '并行格心/面积/邻接 ' + Math.min(N, Math.round(done)) + '/' + N, null);
            return;
          }
          if (m.类型 === '子错误') { 收(false); return; }
          if (m.类型 !== '子结果') return;
          心纬.set(m.心纬, 开始); 心经.set(m.心经, 开始); 心向.set(m.心向, 开始 * 3);
          面积.set(m.面积, 开始); 邻接.set(m.邻接, 开始 * 7); 邻数.set(m.邻数, 开始);
          完成数 += 结束 - 开始;
          块进度[k] = 结束 - 开始;
          const frac = 0.05 + 0.9 * Math.min(1, 完成数 / N);
          进度(请求, '格网', frac, '计算中', '合并格网分块 ' + 完成数 + '/' + N, null);
          if (--剩余 === 0) 收(true);
        };
        w.onerror = () => { 收(false); };
      }
      for (let k = 0; k < 块数; k++) {
        const 开始 = k * 每块, 结束 = Math.min(N, 开始 + 每块);
        if (开始 >= 结束) continue;
        池[k].postMessage({ 命令: '格网分块', 任务: k, 开始, 结束 });
      }
    });
    if (!成功) {
      终止格网工人池();
      进度(请求, '格网', 0.05, '计算中', '并行线程不可用，改为单线程构建…', null);
      return 构建格网(请求);
    }
    进度(请求, '格网', 0.97, '计算中', '整理经纬桶与邻格距离…', null);
    const 桶们 = Array.from({ length: 72 * 36 }, () => []);
    const 边距 = new Float32Array(N * 7);
    let 边数和 = 0, 面积和 = 0;
    for (let i = 0; i < N; i++) {
      面积和 += 面积[i];
      const bj = Math.max(0, Math.min(35, Math.floor((心纬[i] + 90) / 阶段1桶度)));
      const bk = Math.max(0, Math.min(71, Math.floor((心经[i] + 180) / 阶段1桶度)));
      桶们[bj * 72 + bk].push(i);
      const cnt = 邻数[i];
      for (let k = 1; k < cnt; k++) {
        const j = 邻接[i * 7 + k];
        const 点 = 心向[i * 3] * 心向[j * 3] + 心向[i * 3 + 1] * 心向[j * 3 + 1] + 心向[i * 3 + 2] * 心向[j * 3 + 2];
        边距[i * 7 + k] = Math.acos(Math.max(-1, Math.min(1, 点))) * 6371.0088;
        边数和++;
      }
    }
    return {
      层: 4, 格们, 序号, 心纬, 心经, 心向, 面积, 面积和,
      邻接, 邻数, 边距, 桶们, 邻接边数: 边数和 / 2,
    };
  }

  function 构建格网(请求) {
    const 格们 = [];
    for (const 根 of h3.getRes0Cells()) 格们.push(...h3.cellToChildren(根, 4));
    const N = 格们.length;
    const 序号 = new Map();
    for (let i = 0; i < N; i++) 序号.set(格们[i], i);
    const 心纬 = new Float32Array(N), 心经 = new Float32Array(N), 心向 = new Float32Array(N * 3);
    const 面积 = new Float32Array(N);
    const 邻接 = new Int32Array(N * 7);
    邻接.fill(-1);
    const 邻数 = new Uint8Array(N), 边距 = new Float32Array(N * 7);
    const 桶们 = Array.from({ length: 72 * 36 }, () => []);
    let 边数和 = 0;
    for (let i = 0; i < N; i++) {
      const id = 格们[i];
      const [lat, lng] = h3.cellToLatLng(id);
      心纬[i] = lat; 心经[i] = lng;
      const v = K.向量(lng, lat);
      心向[i * 3] = v[0]; 心向[i * 3 + 1] = v[1]; 心向[i * 3 + 2] = v[2];
      面积[i] = h3.cellArea(id, 'km2');
      const bj = Math.max(0, Math.min(35, Math.floor((lat + 90) / 阶段1桶度)));
      const bk = Math.max(0, Math.min(71, Math.floor((lng + 180) / 阶段1桶度)));
      桶们[bj * 72 + bk].push(i);
      邻接[i * 7] = i;
      边距[i * 7] = 0;
      let cnt = 1;
      for (const nid of h3.gridDisk(id, 1)) {
        if (nid === id) continue;
        const j = 序号.get(nid);
        if (j === undefined) continue;
        邻接[i * 7 + cnt] = j;
        边距[i * 7 + cnt] = 距离km(心向, i, j);
        cnt++;
      }
      邻数[i] = cnt;
      边数和 += cnt - 1;
      if ((i & 4095) === 4095) 进度(请求, '格网', (i + 1) / N, '计算中', '格心/面积/邻接 ' + (i + 1) + '/' + N, null);
    }
    let 面积和 = 0;
    for (let i = 0; i < N; i++) 面积和 += 面积[i];
    return {
      层: 4, 格们, 序号, 心纬, 心经, 心向, 面积, 面积和,
      邻接, 邻数, 边距, 桶们, 邻接边数: 边数和 / 2,
    };
  }

  /* ── 球面环绕数与候选格 ── */
  function 环含点(p, 环向) {
    if (!环向 || 环向.length < 3) return false;
    let 和 = 0;
    for (let i = 0; i < 环向.length; i++) {
      const a = 环向[i], b = 环向[(i + 1) % 环向.length];
      const pa = a[0] * p[0] + a[1] * p[1] + a[2] * p[2];
      const pb = b[0] * p[0] + b[1] * p[1] + b[2] * p[2];
      let ax = a[0] - pa * p[0], ay = a[1] - pa * p[1], az = a[2] - pa * p[2];
      let bx = b[0] - pb * p[0], by = b[1] - pb * p[1], bz = b[2] - pb * p[2];
      const la = Math.hypot(ax, ay, az), lb = Math.hypot(bx, by, bz);
      if (la < 1e-12 || lb < 1e-12) {
        if (la < 1e-12 && pa > 0.999999) return true;
        if (lb < 1e-12 && pb > 0.999999) return true;
        continue;
      }
      ax /= la; ay /= la; az /= la;
      bx /= lb; by /= lb; bz /= lb;
      const cx = ay * bz - az * by, cy = az * bx - ax * bz, cz = ax * by - ay * bx;
      const sin = p[0] * cx + p[1] * cy + p[2] * cz;
      const cos = Math.max(-1, Math.min(1, ax * bx + ay * by + az * bz));
      和 += Math.atan2(sin, cos);
    }
    return Math.abs(和) > Math.PI;
  }

  function 环候选格(环经纬, 格网) {
    if (!环经纬 || 环经纬.length < 3) return [];
    const 环向 = 环经纬.map((p) => K.向量(p[0], p[1]));
    const 含北 = 环含点([0, 0, 1], 环向);
    const 含南 = 环含点([0, 0, -1], 环向);
    const lon0 = 环经纬[0][0];
    let lonMin = Infinity, lonMax = -Infinity, latMin = Infinity, latMax = -Infinity;
    for (const [lon, lat] of 环经纬) {
      const u = lon0 + K.规范经度(lon - lon0);
      if (u < lonMin) lonMin = u;
      if (u > lonMax) lonMax = u;
      if (lat < latMin) latMin = lat;
      if (lat > latMax) latMax = lat;
    }
    const 边距 = 1.5;
    if (含北) latMax = 90;
    if (含南) latMin = -90;
    latMin = Math.max(-90, latMin - 边距);
    latMax = Math.min(90, latMax + 边距);
    const j0 = Math.max(0, Math.min(35, Math.floor((latMin + 90) / 阶段1桶度)));
    const j1 = Math.max(0, Math.min(35, Math.floor((latMax + 90 - 1e-9) / 阶段1桶度)));
    let k0, k1;
    if (含北 || 含南 || (lonMax - lonMin) > 350) { k0 = 0; k1 = 71; }
    else {
      k0 = Math.floor((lonMin - 边距 + 180) / 阶段1桶度);
      k1 = Math.floor((lonMax + 边距 + 180) / 阶段1桶度);
      if (k1 - k0 > 71) { k0 = 0; k1 = 71; }
    }
    const 出 = [];
    for (let j = j0; j <= j1; j++) {
      for (let k = k0; k <= k1; k++) {
        const bi = ((k % 72) + 72) % 72;
        const 桶 = 格网.桶们[j * 72 + bi];
        for (let t = 0; t < 桶.length; t++) 出.push(桶[t]);
      }
    }
    return 出;
  }

  // 面内判定加速：除环绕数外，多数环（含绕极冰盖、跨日期变更线环）都落在某个半球内。
  // 对这类环以顶点方向和为中心做球心投影（gnomonic），把球面大圆弧映射成平面直线，
  // 之后用平面偶奇测试。超出半球/退化环退回精确的球面环绕数。
  function 平面化环(环经纬, 环向) {
    const n = 环经纬.length;
    const vec = 环向 && 环向.length === n ? 环向 : 环经纬.map((p) => K.向量(p[0], p[1]));
    let cx = 0, cy = 0, cz = 0;
    for (let i = 0; i < n; i++) { cx += vec[i][0]; cy += vec[i][1]; cz += vec[i][2]; }
    const cl = Math.hypot(cx, cy, cz);
    if (cl < 1e-6) return { 投影: false, 向: vec };
    const c = [cx / cl, cy / cl, cz / cl];
    // e1 ⟂ c
    let rx = 0, ry = 0, rz = 1;
    if (Math.abs(c[2]) > 0.9) { rx = 1; ry = 0; rz = 0; }
    let e1x = c[1] * rz - c[2] * ry, e1y = c[2] * rx - c[0] * rz, e1z = c[0] * ry - c[1] * rx;
    const e1l = Math.hypot(e1x, e1y, e1z) || 1;
    e1x /= e1l; e1y /= e1l; e1z /= e1l;
    const e2x = c[1] * e1z - c[2] * e1y, e2y = c[2] * e1x - c[0] * e1z, e2z = c[0] * e1y - c[1] * e1x;
    const pts = new Float64Array(n * 2);
    let minX = Infinity, maxX = -Infinity, minY = Infinity, maxY = -Infinity;
    for (let i = 0; i < n; i++) {
      const v = vec[i];
      const d = v[0] * c[0] + v[1] * c[1] + v[2] * c[2];
      if (d <= 0.05) return { 投影: false, 向: vec };
      const x = (v[0] * e1x + v[1] * e1y + v[2] * e1z) / d;
      const y = (v[0] * e2x + v[1] * e2y + v[2] * e2z) / d;
      pts[i * 2] = x; pts[i * 2 + 1] = y;
      if (x < minX) minX = x;
      if (x > maxX) maxX = x;
      if (y < minY) minY = y;
      if (y > maxY) maxY = y;
    }
    return { 投影: true, 向: vec, c, e1: [e1x, e1y, e1z], e2: [e2x, e2y, e2z], pts, n, minX, maxX, minY, maxY };
  }

  function 点入平面环(lon, lat, R) {
    if (!R.投影) return 环含点(K.向量(lon, lat), R.向);
    const p = K.向量(lon, lat);
    const d = p[0] * R.c[0] + p[1] * R.c[1] + p[2] * R.c[2];
    if (d <= 1e-6) return false;
    const x = (p[0] * R.e1[0] + p[1] * R.e1[1] + p[2] * R.e1[2]) / d;
    const y = (p[0] * R.e2[0] + p[1] * R.e2[1] + p[2] * R.e2[2]) / d;
    if (x < R.minX || x > R.maxX || y < R.minY || y > R.maxY) return false;
    const pts = R.pts, n = R.n;
    let 内 = false;
    for (let i = 0, j = n - 1; i < n; j = i++) {
      const xi = pts[i * 2], yi = pts[i * 2 + 1], xj = pts[j * 2], yj = pts[j * 2 + 1];
      if (((yi > y) !== (yj > y)) && (x < (xj - xi) * (y - yi) / (yj - yi) + xi)) 内 = !内;
    }
    return 内;
  }

  function 建掩膜(格网, 底面们, 进度回调) {
    const N = 格网.格们.length;
    const 掩膜 = new Uint8Array(N);
    const 总 = 底面们.length;
    for (let fi = 0; fi < 总; fi++) {
      const 面 = 底面们[fi];
      const 外平面 = 平面化环(面.外环, 面.外向量);
      const 洞平面们 = (面.洞们 || []).map((h) => 平面化环(h.经纬, h.向));
      const 候选 = 环候选格(面.外环, 格网);
      for (const idx of 候选) {
        if (面.冰盖) { if (掩膜[idx] === 2) continue; }
        else { if (掩膜[idx] !== 0) continue; }
        if (!点入平面环(格网.心经[idx], 格网.心纬[idx], 外平面)) continue;
        let 在洞 = false;
        for (const 洞 of 洞平面们) if (点入平面环(格网.心经[idx], 格网.心纬[idx], 洞)) { 在洞 = true; break; }
        if (在洞) continue;
        if (面.冰盖) 掩膜[idx] = 2;
        else if (掩膜[idx] === 0) 掩膜[idx] = 1;
      }
      if (进度回调) 进度回调(总 ? (fi + 1) / 总 : 1, '已有面 ' + (fi + 1) + '/' + 总 + '：' + (面.层名 || ''));
    }
    return 掩膜;
  }

  function 面边界样本(点们, 有效) {
    const n = 点们.length;
    const 经纬 = [], 高 = [];
    for (let i = 0; i < n; i++) {
      const 下 = (i + 1) % n;
      const 角 = K.角距(点们[i], 点们[下]);
      const N = Math.max(12, Math.min(240, Math.ceil(角 / 0.25)));
      const 样 = 环曲线段(点们, i, N);
      const cum = [0];
      let 总 = 0;
      for (let k = 1; k <= N; k++) { 总 += K.角距(样[k - 1], 样[k]); cum.push(总); }
      const h0 = 有效.值[i], h1 = 有效.值[下];
      for (let k = (i === 0 ? 0 : 1); k <= N; k++) {
        if (i === n - 1 && k === N) continue;
        const f = 总 > 1e-9 ? cum[k] / 总 : k / N;
        经纬.push(样[k]);
        高.push(h0 + (h1 - h0) * f);
      }
    }
    return { 经纬, 高, 向: 经纬.map((p) => K.向量(p[0], p[1])) };
  }

  function 面落格(面序, 项, 格网, 掩膜, 面T, 面W, 冲突们, 进度回调) {
    const 点们 = 项 && 项.点;
    if (!点们 || 点们.length < 3) return { 有效: false };
    const 有效 = 面有效高程们(项);
    if (!有效.有锚) return { 有效: false };
    const 边 = 面边界样本(点们, 有效);
    if (边.经纬.length < 3) return { 有效: false };
    if (进度回调) 进度回调(0.05, '面 #' + (面序 + 1) + ' 边界采样');
    const 候选 = 环候选格(边.经纬, 格网);
    const 内格 = [];
    for (const idx of 候选) if (环含点(心向值(格网, idx), 边.向)) 内格.push(idx);
    const 标号 = 面序 + 1;
    if (!内格.length) {
      冲突们.push({ 级: '提示', 类: '面过小', 文: '面 #' + 标号 + '：面积太小，未覆盖任何 res 4 格，未写入目标场。' });
      return { 有效: true, 格数: 0, 覆盖: 0 };
    }
    if (进度回调) 进度回调(0.12, '面 #' + 标号 + '：' + 内格.length + ' 格，建立邻接');
    const n = 内格.length;
    const 局 = new Map();
    for (let i = 0; i < n; i++) 局.set(内格[i], i);
    const 邻们 = new Array(n), 边格 = new Uint8Array(n);
    const 高 = new Float32Array(n);
    let 边界和 = 0, 边界数 = 0;
    for (let li = 0; li < n; li++) {
      const gi = 内格[li];
      const 邻数 = 格网.邻数[gi];
      const arr = [];
      for (let k = 1; k < 邻数; k++) {
        const lj = 局.get(格网.邻接[gi * 7 + k]);
        if (lj !== undefined) arr.push(lj);
      }
      邻们[li] = arr;
      if (arr.length < 邻数 - 1) {
        边格[li] = 1;
        const p = 心向值(格网, gi);
        let 最大 = -2, 高值 = 0;
        for (let k = 0; k < 边.向.length; k++) {
          const q = 边.向[k];
          const 点 = p[0] * q[0] + p[1] * q[1] + p[2] * q[2];
          if (点 > 最大) { 最大 = 点; 高值 = 边.高[k]; }
        }
        高[li] = 高值;
        边界和 += 高值;
        边界数++;
      }
    }
    const 边界均 = 边界数 ? 边界和 / 边界数 : (边.高.reduce((a, b) => a + b, 0) / Math.max(1, 边.高.length));
    const 内们 = [];
    for (let li = 0; li < n; li++) if (!边格[li]) { 高[li] = 边界均; 内们.push(li); }
    const ω = 1.8;
    for (let it = 0; it < 300 && 内们.length; it++) {
      let 最大差 = 0;
      for (let t = 0; t < 内们.length; t++) {
        const li = 内们[t], nb = 邻们[li];
        if (!nb.length) continue;
        let 和 = 0;
        for (let k = 0; k < nb.length; k++) 和 += 高[nb[k]];
        const 旧 = 高[li];
        const 新 = 旧 + ω * (和 / nb.length - 旧);
        const 差 = Math.abs(新 - 旧);
        if (差 > 最大差) 最大差 = 差;
        高[li] = 新;
      }
      if (进度回调 && (it % 10 === 9)) 进度回调(0.12 + 0.86 * Math.min(1, (it + 1) / 300), '面 #' + 标号 + ' 调和迭代 ' + (it + 1) + '/300');
      if (最大差 < 0.5) break;
    }
    let 覆盖 = 0, 海洋忽略 = 0;
    for (let li = 0; li < n; li++) {
      const gi = 内格[li];
      if (掩膜[gi] === 0) { 海洋忽略++; continue; }
      面T[gi] = 高[li];
      面W[gi] = 1;
      覆盖++;
    }
    if (海洋忽略 > 0) {
      冲突们.push({
        级: '冲突', 类: '面-海陆优先级',
        文: '面 #' + 标号 + '：内部 ' + 海洋忽略 + ' 个 H3 格位于海洋，已按「海陆分布 > 面设定」忽略；有效写入 ' + 覆盖 + ' 格。',
      });
    }
    if (进度回调) 进度回调(1, '面 #' + 标号 + ' 完成');
    return { 有效: true, 格数: n, 覆盖 };
  }

  function 线落格(线序, 项, 格网, 掩膜, 线T, 线W, 冲突们) {
    const 点们 = 项 && 项.点;
    if (!点们 || 点们.length < 2) return { 有效: false };
    const 有效 = 线有效高程们(项);
    if (!有效.有锚) return { 有效: false };
    const 序号 = 格网.序号;
    let 总样 = 0, 截断 = 0, 首截 = null;
    let 高最小 = Infinity, 高最大 = -Infinity, 全最小 = Infinity, 全最大 = -Infinity;
    const n = 点们.length;
    for (let i = 0; i < n - 1; i++) {
      const 角 = K.角距(点们[i], 点们[i + 1]);
      const N = Math.max(4, Math.min(240, Math.ceil(角 / 0.25)));
      const 样 = 线曲线段(点们, i, N);
      const cum = [0];
      let 总 = 0;
      for (let k = 1; k <= N; k++) { 总 += K.角距(样[k - 1], 样[k]); cum.push(总); }
      const h0 = 有效.值[i], h1 = 有效.值[i + 1];
      for (let k = (i === 0 ? 0 : 1); k <= N; k++) {
        const f = 总 > 1e-9 ? cum[k] / 总 : k / N;
        const h = h0 + (h1 - h0) * f;
        const [lon, lat] = 样[k];
        const v = K.向量(lon, lat);
        const cid = h3.latLngToCell(lat, lon, 4);
        const cidx = 序号.get(cid);
        const cm = cidx === undefined ? 0 : 掩膜[cidx];
        const 有效样 = h > 1e-9 ? cm !== 0 : (h < -1e-9 ? cm === 0 : true);
        总样++;
        if (h < 全最小) 全最小 = h;
        if (h > 全最大) 全最大 = h;
        if (!有效样) {
          截断++;
          if (!首截) 首截 = [lon, lat];
          continue;
        }
        if (h < 高最小) 高最小 = h;
        if (h > 高最大) 高最大 = h;
        for (const nid of h3.gridDisk(cid, 阶段1模糊环数)) {
          const j = 序号.get(nid);
          if (j === undefined) continue;
          if (h > 1e-9 && 掩膜[j] === 0) continue;
          if (h < -1e-9 && 掩膜[j] !== 0) continue;
          const k3 = j * 3;
          const 点 = v[0] * 格网.心向[k3] + v[1] * 格网.心向[k3 + 1] + v[2] * 格网.心向[k3 + 2];
          const d = Math.acos(Math.max(-1, Math.min(1, 点))) * 6371.0088;
          if (d > 阶段1模糊截断km) continue;
          const w = Math.exp(-(d * d) / (2 * 阶段1模糊σkm * 阶段1模糊σkm));
          线T[j] += w * h;
          线W[j] += w;
        }
      }
    }
    const 有效样数 = 总样 - 截断;
    const 有负 = 全最小 < 0, 有正 = 全最大 > 0;
    const 类型 = 有正 && 有负 ? '起伏线' : (有负 ? '海沟/凹陷线' : (有正 ? '山脉/隆起线' : '零高程线'));
    const 标号 = 线序 + 1;
    const 首截文 = 首截 ? '首处 ' + 首截[0].toFixed(2) + '°, ' + 首截[1].toFixed(2) + '°' : '';
    if (总样 && 截断 === 总样) {
      冲突们.push({
        级: '冲突', 类: '线截断',
        文: '线 #' + 标号 + '（' + 类型 + '）：全部 ' + 总样 + ' 个采样都落在无效域，已整条忽略' + (首截文 ? '（' + 首截文 + '）' : '') + '（正高程仅陆地/冰盖，负高程仅海洋）。',
      });
    } else if (截断 > 0) {
      冲突们.push({
        级: '冲突', 类: '线截断',
        文: '线 #' + 标号 + '（' + 类型 + '）：' + 总样 + ' 个采样中 ' + 截断 + ' 个落在无效域，已截断' + (首截文 ? '（' + 首截文 + '）' : '') + '（正高程仅陆地/冰盖，负高程仅海洋）。',
      });
    }
    return { 总样, 截断, 有效: 有效样数, 类型, 高最小: 有效样数 ? 高最小 : 0, 高最大: 有效样数 ? 高最大 : 0 };
  }

  /* ══ 阶段 1 内核（阶段 1 / 阶段 2 共用） ══ */

  async function 阶段1内核(m) {
    const 请求 = m.请求;
    const 起 = performance.now();
    const 底面输入 = Array.isArray(m.底面们) ? m.底面们 : [];
    const 约束 = m.约束 && typeof m.约束 === 'object' ? m.约束 : { 线: [], 面: [] };
    const 线们 = Array.isArray(约束.线) ? 约束.线 : [];
    const 面们 = Array.isArray(约束.面) ? 约束.面 : [];
    const 底面统计 = m.底面统计 || { 层数: 0, 组数: 底面输入.length, 冰盖面数: 0 };
    const 分项 = { 格网: 0, 掩膜: 0, 线: 0, 面: 0, 合并: 0 };
    let 格网缓存 = false;

    let t = performance.now();
    if (!阶段1格网) {
      进度(请求, '格网', 0, '计算中', '准备构建 H3 res4 格网…', null);
      阶段1格网 = await 构建格网并行(请求);
    } else 格网缓存 = true;
    const 格网 = 阶段1格网;
    分项.格网 = 格网缓存 ? 0 : performance.now() - t;
    进度(请求, '格网', 1, '完成', 格网缓存 ? '复用缓存格网（' + 格网.格们.length + ' 格）' : 格网.格们.length + ' 格；邻接边 ' + 格网.邻接边数, 分项.格网);

    t = performance.now();
    进度(请求, '掩膜', 0, '计算中', '读取底面并生成海陆/冰盖掩膜…', null);
    const 底面们 = 底面输入.map((f) => ({
      ...f,
      外向量: f.外环.map((p) => K.向量(p[0], p[1])),
      洞们: (f.洞们 || []).map((h) => ({ 经纬: h, 向: h.map((p) => K.向量(p[0], p[1])) })),
    }));
    const 掩膜 = 建掩膜(格网, 底面们, (frac, 说明) => 进度(请求, '掩膜', frac, '计算中', 说明, null));
    const N = 格网.格们.length;
    let 海数 = 0, 陆数 = 0, 冰数 = 0;
    for (let i = 0; i < N; i++) {
      if (掩膜[i] === 1) 陆数++;
      else if (掩膜[i] === 2) 冰数++;
      else 海数++;
    }
    分项.掩膜 = performance.now() - t;
    进度(请求, '掩膜', 1, '完成', '海洋 ' + 海数 + ' / 陆地 ' + 陆数 + ' / 冰盖 ' + 冰数, 分项.掩膜);

    const 面T = new Float32Array(N), 面W = new Float32Array(N);
    const 线T = new Float32Array(N), 线W = new Float32Array(N);
    const 冲突们 = [];

    // 线
    t = performance.now();
    进度(请求, '线', 0, '计算中', 线们.length ? '准备折线目标场…' : '无线约束', null);
    let 有效线数 = 0, 线采样总 = 0, 线采样截断 = 0;
    for (let li = 0; li < 线们.length; li++) {
      if (线们.length) 进度(请求, '线', li / 线们.length, '计算中', '线 #' + (li + 1) + '/' + 线们.length, null);
      const r = 线落格(li, 线们[li], 格网, 掩膜, 线T, 线W, 冲突们);
      if (r.有效) { 有效线数++; 线采样总 += r.总样; 线采样截断 += r.截断; }
    }
    分项.线 = performance.now() - t;
    进度(请求, '线', 1, '完成', 线们.length ? ('有效线 ' + 有效线数 + '；采样 ' + 线采样总 + '，截断 ' + 线采样截断) : '无线约束', 分项.线);

    // 面
    t = performance.now();
    进度(请求, '面', 0, '计算中', 面们.length ? '准备面调和场…' : '无面约束', null);
    let 有效面数 = 0;
    for (let fi = 0; fi < 面们.length; fi++) {
      const 回调 = (frac, 说明) => 进度(请求, '面', Math.min(0.999, (fi + Math.max(0, Math.min(1, frac))) / 面们.length), '计算中', 说明, null);
      const r = 面落格(fi, 面们[fi], 格网, 掩膜, 面T, 面W, 冲突们, 回调);
      if (r.有效) 有效面数++;
      if (面们.length) 进度(请求, '面', (fi + 1) / 面们.length, '计算中', '面 #' + (fi + 1) + '/' + 面们.length, null);
    }
    分项.面 = performance.now() - t;
    进度(请求, '面', 1, '完成', 面们.length ? ('有效面 ' + 有效面数 + '；共 ' + 面们.length + ' 个') : '无面约束', 分项.面);

    // 合并
    t = performance.now();
    进度(请求, '合并', 0, '计算中', '合并线/面目标场并生成预览色带…', null);
    const T = new Float32Array(N), W = new Float32Array(N);
    let 目标格数 = 0, 线覆盖格 = 0, 面覆盖格 = 0, 线覆盖面格 = 0;
    let tMin = Infinity, tMax = -Infinity;
    for (let i = 0; i < N; i++) {
      if (线W[i] > 0) {
        T[i] = 线T[i] / 线W[i];
        W[i] = 1 - Math.exp(-线W[i]);
        目标格数++; 线覆盖格++;
        if (面W[i] > 0) 线覆盖面格++;
      } else if (面W[i] > 0) {
        T[i] = 面T[i];
        W[i] = 面W[i];
        目标格数++; 面覆盖格++;
      } else continue;
      if (T[i] < tMin) tMin = T[i];
      if (T[i] > tMax) tMax = T[i];
    }
    const 目标格Id们 = new Array(目标格数);
    const 目标带们 = new Uint8Array(目标格数);
    let oi = 0;
    for (let i = 0; i < N; i++) {
      if (W[i] > 0) { 目标格Id们[oi] = 格网.格们[i]; 目标带们[oi] = 带索引(T[i]); oi++; }
    }
    分项.合并 = performance.now() - t;
    const 耗时 = +(performance.now() - 起).toFixed(1);
    const 摘要 = {
      耗时, 格数: N, 格层: 4,
      掩膜统计: { 海洋: 海数, 陆地: 陆数, 冰盖: 冰数 },
      底面统计: { 层数: 底面统计.层数 || 0, 组数: 底面统计.组数 == null ? 底面输入.length : 底面统计.组数, 冰盖面数: 底面统计.冰盖面数 || 0 },
      目标格数,
      覆盖统计: { 线格: 线覆盖格, 面格: 面覆盖格, 线覆盖面格 },
      约束统计: {
        线总数: 线们.length, 有效线数,
        面总数: 面们.length, 有效面数,
        线采样总, 线采样截断,
      },
      目标范围: 目标格数 ? [+tMin.toFixed(1), +tMax.toFixed(1)] : null,
      格网统计: { 格数: N, 邻接边数: 格网.邻接边数, 面积和: +格网.面积和.toFixed(1) },
      冲突们,
      分项耗时: { 格网: +分项.格网.toFixed(1), 掩膜: +分项.掩膜.toFixed(1), 线: +分项.线.toFixed(1), 面: +分项.面.toFixed(1), 合并: +分项.合并.toFixed(1) },
      格网缓存: 格网缓存,
    };
    进度(请求, '合并', 1, '完成', '目标格 ' + 目标格数 + '；报告 ' + 冲突们.length + ' 项', 分项.合并);
    最后结果 = { 掩膜, T, W, 线T, 线W, 格网 };
    return { 格网, 掩膜, T, W, 线T, 线W, 面T, 面W, 目标格Id们, 目标带们, 摘要 };
  }

  async function 计算阶段1(m) {
    const r = await 阶段1内核(m);
    self.postMessage({
      类型: '完成', 请求: m.请求, 阶段: 1,
      摘要: r.摘要, 目标格Id们: r.目标格Id们, 目标带们: r.目标带们,
    }, [r.目标带们.buffer]);
  }

  /* ══ 阶段 2/3 公共数学 ══ */

  const 粗模阈值 = [-800, -500, -250, -100, -20, 20, 100, 250, 500, 1000, 2000, Infinity];
  const 欧拉弧度换算 = 637.10088;   // ω_cm → rad/Myr 的换算

  function 叉乘(a, b) {
    return [a[1] * b[2] - a[2] * b[1], a[2] * b[0] - a[0] * b[2], a[0] * b[1] - a[1] * b[0]];
  }
  function 点乘(a, b) { return a[0] * b[0] + a[1] * b[1] + a[2] * b[2]; }
  function 单位化(v) {
    const l = Math.hypot(v[0], v[1], v[2]);
    return l > 1e-12 ? [v[0] / l, v[1] / l, v[2] / l] : [1, 0, 0];
  }
  function 粗模带索引(v) {
    for (let i = 0; i < 粗模阈值.length; i++) if (v < 粗模阈值[i]) return i;
    return 粗模阈值.length - 1;
  }
  function 随机源(种子) {
    let a = 种子 >>> 0;
    return () => {
      a |= 0; a = a + 0x6D2B79F5 | 0;
      let t = Math.imul(a ^ a >>> 15, 1 | a);
      t = t + Math.imul(t ^ t >>> 7, 61 | t) ^ t;
      return ((t ^ t >>> 14) >>> 0) / 4294967296;
    };
  }
  function 解线性组(A, b, n) {
    for (let col = 0; col < n; col++) {
      let piv = col, max = Math.abs(A[col * n + col]);
      for (let r = col + 1; r < n; r++) {
        const v = Math.abs(A[r * n + col]);
        if (v > max) { max = v; piv = r; }
      }
      if (max < 1e-15) continue;
      if (piv !== col) {
        for (let k = col; k < n; k++) { const t = A[col * n + k]; A[col * n + k] = A[piv * n + k]; A[piv * n + k] = t; }
        const tb = b[col]; b[col] = b[piv]; b[piv] = tb;
      }
      const d = A[col * n + col];
      for (let r = col + 1; r < n; r++) {
        const f = A[r * n + col] / d;
        if (!f) continue;
        for (let k = col; k < n; k++) A[r * n + k] -= f * A[col * n + k];
        b[r] -= f * b[col];
      }
    }
    const x = new Float64Array(n);
    for (let i = n - 1; i >= 0; i--) {
      let s = b[i];
      for (let j = i + 1; j < n; j++) s -= A[i * n + j] * x[j];
      const d = A[i * n + i];
      x[i] = Math.abs(d) > 1e-15 ? s / d : 0;
    }
    return x;
  }
  function 形心向量(点们) {
    let x = 0, y = 0, z = 0;
    for (const p of 点们) {
      const v = K.向量(p[0], p[1]);
      x += v[0]; y += v[1]; z += v[2];
    }
    return 单位化([x, y, z]);
  }
  // 自北顺时针方位角 向（度）+ 速率 速（cm/年）→ 在 p 处的切向速度向量（cm/年）
  function 速度向量(p, 向, 速) {
    const ll = K.经纬(p);
    const lon = ll[0] * K.D2R, lat = ll[1] * K.D2R;
    const 北 = [-Math.cos(lon) * Math.sin(lat), -Math.sin(lon) * Math.sin(lat), Math.cos(lat)];
    const 东 = [-Math.sin(lon), Math.cos(lon), 0];
    const th = 向 * K.D2R, c = Math.cos(th), s = Math.sin(th);
    return [
      (北[0] * c + 东[0] * s) * 速,
      (北[1] * c + 东[1] * s) * 速,
      (北[2] * c + 东[2] * s) * 速,
    ];
  }
  function 速率方位(p, v) {
    const ll = K.经纬(p);
    const lon = ll[0] * K.D2R, lat = ll[1] * K.D2R;
    const 北 = [-Math.cos(lon) * Math.sin(lat), -Math.sin(lon) * Math.sin(lat), Math.cos(lat)];
    const 东 = [-Math.sin(lon), Math.cos(lon), 0];
    const vn = 点乘(v, 北), ve = 点乘(v, 东);
    let 向 = Math.atan2(ve, vn) * K.R2D;
    向 = ((向 % 360) + 360) % 360;
    return { 速: Math.hypot(vn, ve), 向 };
  }
  function 欧拉描述(w) {
    const l = Math.hypot(w[0], w[1], w[2]);
    return {
      欧拉极: l > 1e-12 ? K.经纬([w[0] / l, w[1] / l, w[2] / l]) : null,
      角速度: +(l / 欧拉弧度换算 * K.R2D).toFixed(4),
    };
  }

  function 计算板块粗模(基, 约束, 请求) {
    const 起 = performance.now();
    const 格网 = 基.格网;
    const N = 格网.格们.length;
    const 掩膜 = 基.掩膜;
    const 线T = 基.线T, 线W = 基.线W;
    const 邻接 = 格网.邻接, 邻数 = 格网.邻数, 心向 = 格网.心向;
    const 分项 = { 欧拉极: 0, 板块: 0, 边界: 0, 构造: 0, 粗模合并: 0 };
    const 阶段2冲突 = [];
    const 约束面 = Array.isArray(约束.面) ? 约束.面 : [];
    const 约束线 = Array.isArray(约束.线) ? 约束.线 : [];
    let 上次进度 = 0;

    /* 1. 读取 F 面：直接作为大陆核心种子；原始线几何作为软边界，可把核心分块 */
    let t = performance.now();
    进度(请求, '欧拉极', 0, '计算中', '读取 F 面核心与线轴约束…', null);
    const 面们 = [];
    for (let bi = 0; bi < 约束面.length; bi++) {
      const 项 = 约束面[bi];
      const 点们 = 项 && Array.isArray(项.点) ? 项.点.filter((p) => Array.isArray(p) && isFinite(p[0]) && isFinite(p[1])) : [];
      if (点们.length < 3) continue;
      const 点 = 点们.map((p) => [p[0], p[1]]);
      const 外向量 = 点.map((q) => K.向量(q[0], q[1]));
      面们.push({ 序: bi, 点, p: 形心向量(点), 外向量, 平面: 平面化环(点, 外向量), 格们: [] });
    }
    for (const 面 of 面们) {
      const 候选 = 环候选格(面.点, 格网);
      for (const idx of 候选) {
        if (点入平面环(格网.心经[idx], 格网.心纬[idx], 面.平面)) 面.格们.push(idx);
      }
      if (!面.格们.length) {
        const ll = K.经纬(面.p);
        try {
          const cid = h3.latLngToCell(ll[1], ll[0], 4);
          const idx = 格网.序号.get(cid);
          if (idx !== undefined) 面.格们.push(idx);
        } catch (错) {}
      }
    }
    const 面数 = 面们.length;

    // 原始线采样的“线轴格”：从给定山脉/海沟线推导板块边界，不再额外画陆块
    const 线轴 = new Uint8Array(N);
    const 线采样点 = [];   // 每条线的单位向量采样（供线侧种子使用）
    for (let li = 0; li < 约束线.length; li++) {
      const 项 = 约束线[li];
      if (!项 || !Array.isArray(项.点) || 项.点.length < 2) continue;
      const 点们 = 项.点;
      const 点列 = [];
      for (let i = 0; i < 点们.length - 1; i++) {
        const 角 = K.角距(点们[i], 点们[i + 1]);
        const Ns = Math.max(2, Math.min(180, Math.ceil(角 / 0.38)));
        const 样 = 线曲线段(点们, i, Ns);
        for (let k = (i === 0 ? 0 : 1); k <= Ns; k++) {
          const [lon, lat] = 样[k];
          const p = K.向量(lon, lat);
          点列.push({ p, lon, lat });
          let cid;
          try { cid = h3.latLngToCell(lat, lon, 4); } catch (错) { continue; }
          const idx = 格网.序号.get(cid);
          if (idx !== undefined) {
            线轴[idx] = 1;
            const cnt = 邻数[idx];
            for (let k = 1; k < cnt; k++) 线轴[邻接[idx * 7 + k]] = 1;
          }
        }
      }
      线采样点.push({ 线序: li, 点列 });
    }

    /* 2. F 面核心格（去掉线轴格）→ 连通核心板块；线轴不阻断整个核心时核心保持一块 */
    const 核心格 = new Uint8Array(N);
    for (const 面 of 面们) for (const idx of 面.格们) 核心格[idx] = 1;
    const 陆核 = 核心格.slice();
    const 核心访 = new Uint8Array(N);
    const 板块 = new Int16Array(N); 板块.fill(-1);
    const 板块们 = [];
    const 单位心 = (cells) => {
      let x = 0, y = 0, z = 0;
      for (const idx of cells) { const k = idx * 3; x += 心向[k]; y += 心向[k + 1]; z += 心向[k + 2]; }
      return 单位化([x, y, z]);
    };
    const 队 = new Int32Array(N);
    for (let i = 0; i < N; i++) {
      if (!核心格[i] || 线轴[i] || 核心访[i]) continue;
      let head = 0, tail = 0;
      队[tail++] = i; 核心访[i] = 1;
      const cells = [];
      while (head < tail) {
        const cur = 队[head++];
        cells.push(cur);
        const cnt = 邻数[cur];
        for (let k = 1; k < cnt; k++) {
          const nb = 邻接[cur * 7 + k];
          if (核心格[nb] && !线轴[nb] && !核心访[nb]) { 核心访[nb] = 1; 队[tail++] = nb; }
        }
      }
      const pid = 板块们.length;
      板块们.push({
        序: pid, 类型: '核心', 名: '核心 ' + (pid + 1), 来源: [],
        ω: [0, 0, 0], 中心: 单位心(cells), 中心速: 0, 中心向: 0, 格数: 0, 面积: 0,
      });
      for (const idx of cells) 板块[idx] = pid;
    }
    // 极端情况：某个 F 面的格全落在线上或被清空，给形心格补一个核心种子
    for (const 面 of 面们) {
      let 有 = false;
      for (const idx of 面.格们) if (板块[idx] >= 0) { 有 = true; break; }
      if (有) continue;
      let idx = 面.格们.find((x) => 板块[x] < 0);
      if (idx === undefined) {
        const ll = K.经纬(面.p);
        try { idx = 格网.序号.get(h3.latLngToCell(ll[1], ll[0], 4)); } catch (错) { idx = undefined; }
      }
      if (idx === undefined) continue;
      const pid = 板块们.length;
      板块们.push({ 序: pid, 类型: '核心', 名: '核心 ' + (pid + 1), 来源: [面.序 + 1], ω: [0, 0, 0], 中心: 心向值(格网, idx), 中心速: 0, 中心向: 0, 格数: 0, 面积: 0 });
      板块[idx] = pid; 陆核[idx] = 1;
    }
    // 反向标出每个核心板块的 F 面来源；同一 F 面被线切成多块时给出提示
    const 面切数 = new Int32Array(面数);
    for (let fi = 0; fi < 面数; fi++) {
      const 见 = new Set();
      for (const idx of 面们[fi].格们) {
        const pid = 板块[idx];
        if (pid < 0) continue;
        if (!见.has(pid)) {
          见.add(pid);
          const p = 板块们[pid];
          if (p && p.类型 === '核心' && !p.来源.includes(面们[fi].序 + 1)) p.来源.push(面们[fi].序 + 1);
        }
      }
      面切数[fi] = 见.size;
      if (见.size > 1) {
        阶段2冲突.push({ 级: '提示', 类: '面核心', 文: 'F 面 #' + (面们[fi].序 + 1) + ' 被山脉/海沟线分割为 ' + 见.size + ' 个核心板块（仍作为大陆核心，不要求整面刚性一致）。' });
      }
    }
    const 核心板数 = 板块们.filter((p) => p.类型 === '核心').length;
    for (const p of 板块们) p.名 = p.类型 === '核心' && p.来源.length ? ('核心 #' + p.来源.join(',')) : p.名;

    /* 线两侧的自动板块种子：让每条线（不在核心内时）产生跨线板块，从而能反推相对运动 */
    进度(请求, '欧拉极', 0.6, '计算中', '在线两侧布置自动板块种子…', null);
    let 线侧板数 = 0;
    for (const 线 of 线采样点) {
      const 列 = 线.点列;
      if (列.length < 2) continue;
      const 站位 = [];
      const 步长 = Math.max(1, Math.floor(列.length / Math.max(1, Math.ceil(列.length * 0.38 / 1.7))));
      for (let k = 0; k < 列.length; k += 步长) 站位.push(k);
      if (站位.length >= 2 && 站位[站位.length - 1] !== 列.length - 1) 站位.push(列.length - 1);
      const 左格 = new Set(), 右格 = new Set();
      for (let si = 0; si < 站位.length; si++) {
        const k = 站位[si];
        const 前 = 列[Math.max(0, k - 1)], 后 = 列[Math.min(列.length - 1, k + 1)];
        const p = 列[k].p;
        let tx = 后.p[0] - 前.p[0], ty = 后.p[1] - 前.p[1], tz = 后.p[2] - 前.p[2];
        const td = tx * p[0] + ty * p[1] + tz * p[2];
        tx -= td * p[0]; ty -= td * p[1]; tz -= td * p[2];
        const tl = Math.hypot(tx, ty, tz);
        if (tl < 1e-9) continue;
        tx /= tl; ty /= tl; tz /= tl;
        const nx = p[1] * tz - p[2] * ty, ny = p[2] * tx - p[0] * tz, nz = p[0] * ty - p[1] * tx;
        const δ = 2.1 * K.D2R, cd = Math.cos(δ), sd = Math.sin(δ);
        for (const 侧 of [1, -1]) {
          const q = 单位化([p[0] * cd + nx * sd * 侧, p[1] * cd + ny * sd * 侧, p[2] * cd + nz * sd * 侧]);
          const ll = K.经纬(q);
          let cid;
          try { cid = h3.latLngToCell(ll[1], ll[0], 4); } catch (错) { continue; }
          const idx = 格网.序号.get(cid);
          if (idx === undefined || 线轴[idx] || 板块[idx] >= 0) continue;
          if (侧 > 0) 左格.add(idx); else 右格.add(idx);
        }
      }
      for (const [格集, 侧名] of [[左格, '左'], [右格, '右']]) {
        if (!格集.size) continue;
        const pid = 板块们.length;
        板块们.push({
          序: pid, 类型: '线侧', 名: '线侧板块 ' + (++线侧板数) + '（线 #' + (线.线序 + 1) + '）', 来源: [],
          ω: [0, 0, 0], 中心: 单位心([...格集]), 中心速: 0, 中心向: 0, 格数: 0, 面积: 0,
        });
        for (const idx of 格集) if (板块[idx] < 0) 板块[idx] = pid;
      }
    }

    /* 3. 自动补全板块 + 多源生长（F 面核心、线侧种子、自动种子共同生长） */
    t = performance.now();
    进度(请求, '板块', 0, '计算中', '自动补全板块并布置种子…', null);
    const 已选点 = 板块们.map((p) => p.中心);
    const 自动种们 = [];
    const 自动数 = Math.max(4, 14 - 核心板数 - 线侧板数);
    const 黄金角 = Math.PI * (3 - Math.sqrt(5));
    const 相 = 0.37;
    const 候选总 = 自动数 * 8;
    const 候选点 = [];
    for (let k = 0; k < 候选总; k++) {
      const z = 1 - 2 * ((k + 0.5) / 候选总);
      const r = Math.sqrt(Math.max(0, 1 - z * z));
      const th = 黄金角 * k + 相;
      候选点.push([r * Math.cos(th), r * Math.sin(th), z]);
    }
    const 洗牌随 = 随机源(424242 + 面数 * 97 + 核心板数 * 13);
    for (let i = 候选点.length - 1; i > 0; i--) {
      const j = Math.floor(洗牌随() * (i + 1));
      const tmp = 候选点[i]; 候选点[i] = 候选点[j]; 候选点[j] = tmp;
    }
    for (let 轮 = 0; 轮 < 2 && 自动种们.length < 自动数; 轮++) {
      const 最小角 = 轮 === 0 ? 20 : 8;
      const cosMin = Math.cos(最小角 * K.D2R);
      for (const p of 候选点) {
        if (自动种们.length >= 自动数) break;
        let 太近 = false;
        for (const q of 已选点) if (点乘(p, q) > cosMin) { 太近 = true; break; }
        if (太近) continue;
        const ll = K.经纬(p);
        let cid;
        try { cid = h3.latLngToCell(ll[1], ll[0], 4); } catch (错) { continue; }
        const idx = 格网.序号.get(cid);
        if (idx === undefined || 板块[idx] >= 0 || 线轴[idx]) continue;
        已选点.push(p);
        自动种们.push({ idx, p });
      }
    }
    if (!自动种们.length) {
      let 首未 = -1;
      for (let i = 0; i < N; i++) if (板块[i] < 0 && !线轴[i]) { 首未 = i; break; }
      if (首未 < 0) for (let i = 0; i < N; i++) if (板块[i] < 0) { 首未 = i; break; }
      if (首未 >= 0) 自动种们.push({ idx: 首未, p: 心向值(格网, 首未) });
    }
    for (let ai = 0; ai < 自动种们.length; ai++) {
      const s = 自动种们[ai];
      const pid = 板块们.length;
      板块们.push({ 序: pid, 类型: '自动', 名: '自动板块 ' + (ai + 1), 来源: [], ω: [0, 0, 0], 中心: s.p, 中心速: 0, 中心向: 0, 格数: 0, 面积: 0 });
      if (板块[s.idx] < 0) 板块[s.idx] = pid;
    }
    const 自动板块数 = 板块们.filter((p) => p.类型 === '自动').length;
    const dist = new Float64Array(N).fill(Infinity);
    const 堆格 = [], 堆距 = [];
    const 入堆 = (idx, d) => {
      let i = 堆格.length;
      堆格.push(idx); 堆距.push(d);
      while (i > 0) {
        const p = (i - 1) >> 1;
        if (堆距[p] <= d) break;
        堆格[i] = 堆格[p]; 堆距[i] = 堆距[p];
        i = p;
      }
      堆格[i] = idx; 堆距[i] = d;
    };
    const 出堆 = () => {
      const 顶格 = 堆格[0], 顶距 = 堆距[0];
      const 末格 = 堆格.pop(), 末距 = 堆距.pop();
      if (堆格.length) {
        let i = 0; const n = 堆格.length;
        while (true) {
          let l = i * 2 + 1, r = l + 1, s = i;
          if (l < n && 堆距[l] < 末距) s = l;
          if (r < n && 堆距[r] < (s === i ? 末距 : 堆距[s])) s = r;
          if (s === i) break;
          堆格[i] = 堆格[s]; 堆距[i] = 堆距[s]; i = s;
        }
        堆格[i] = 末格; 堆距[i] = 末距;
      }
      return [顶格, 顶距];
    };
    let 已归属 = 0;
    for (let i = 0; i < N; i++) if (板块[i] >= 0) { dist[i] = 0; 入堆(i, 0); 已归属++; }
    let 弹出数 = 0;
    while (堆格.length) {
      const 弹 = 出堆();
      const i = 弹[0], d = 弹[1];
      if (d > dist[i] + 1e-9) continue;
      弹出数++;
      const pi = 板块[i];
      const cnt = 邻数[i];
      for (let k = 1; k < cnt; k++) {
        const j = 邻接[i * 7 + k];
        let 步 = 1;
        if (线轴[j]) 步 += 5.5;
        const nd = d + 步;
        if (nd + 1e-9 < dist[j]) {
          if (板块[j] < 0) 已归属++;
          dist[j] = nd;
          板块[j] = pi;
          入堆(j, nd);
        }
      }
      if ((弹出数 & 4095) === 0 && performance.now() - 上次进度 > 60) {
        上次进度 = performance.now();
        进度(请求, '板块', 0.15 + 0.8 * Math.min(1, Math.max(已归属, 弹出数) / N), '计算中', '板块生长 ' + Math.min(N, 已归属) + '/' + N, null);
      }
    }
    for (let i = 0; i < N; i++) if (板块[i] < 0) 板块[i] = 0;
    for (let i = 0; i < N; i++) {
      const p = 板块们[板块[i]];
      if (p) { p.格数++; p.面积 += 格网.面积[i]; }
    }
    // 用最终格心更新每个板块中心（线侧/核心板块原来只按种子算过近似中心）
    {
      const sx = new Float64Array(板块们.length), sy = new Float64Array(板块们.length), sz = new Float64Array(板块们.length);
      for (let i = 0; i < N; i++) {
        const pid = 板块[i], k = i * 3;
        sx[pid] += 心向[k]; sy[pid] += 心向[k + 1]; sz[pid] += 心向[k + 2];
      }
      for (let pid = 0; pid < 板块们.length; pid++) {
        const l = Math.hypot(sx[pid], sy[pid], sz[pid]);
        if (l > 1e-9) 板块们[pid].中心 = [sx[pid] / l, sy[pid] / l, sz[pid] / l];
      }
    }
    分项.板块 = performance.now() - t;
    进度(请求, '板块', 1, '完成', '板块 ' + 板块们.length + '（F 面核心 ' + 核心板数 + ' / 线侧 ' + 线侧板数 + ' / 自动 ' + 自动板块数 + '）', 分项.板块);

    /* 3. 线约束 → 最小二乘拟合各板块欧拉向量（软约束） + 板块边界相对速度 */
    t = performance.now();
    进度(请求, '边界', 0, '计算中', '沿线采样并匹配两侧板块…', null);
    const 异板缓存 = new Map();
    const 最近异板 = (idx) => {
      if (异板缓存.has(idx)) return 异板缓存.get(idx);
      const 起板 = 板块[idx];
      if (起板 < 0) return null;
      let 当 = [idx];
      const 已访 = new Set([idx]);
      let 最佳 = null;
      const pi = 心向值(格网, idx);
      for (let 跳 = 1; 跳 <= 3 && 当.length; 跳++) {
        const 下 = [];
        let 佳 = null, 佳角 = Infinity;
        for (const c of 当) {
          const cnt = 邻数[c];
          for (let k = 1; k < cnt; k++) {
            const nb = 邻接[c * 7 + k];
            const pnb = 板块[nb];
            if (pnb === 起板) {
              if (!已访.has(nb)) { 已访.add(nb); 下.push(nb); }
            } else if (pnb >= 0) {
              const pj = 心向值(格网, nb);
              const 角 = Math.acos(Math.max(-1, Math.min(1, 点乘(pi, pj))));
              if (角 < 佳角) { 佳角 = 角; 佳 = { idx: nb, 跳, 角 }; }
            }
          }
        }
        if (佳) { 最佳 = 佳; break; }
        当 = 下;
      }
      异板缓存.set(idx, 最佳);
      return 最佳;
    };
    const 线约束们 = [];
    let 有效线数 = 0, 内部线样本数 = 0, 采样约束数 = 0, 目标速和 = 0;
    for (let li = 0; li < 约束线.length; li++) {
      const 项 = 约束线[li];
      if (!项 || !Array.isArray(项.点) || 项.点.length < 2) continue;
      const 有效 = 线有效高程们(项);
      if (!有效.有锚) continue;
      有效线数++;
      const 点们 = 项.点;
      for (let i = 0; i < 点们.length - 1; i++) {
        const 角 = K.角距(点们[i], 点们[i + 1]);
        const Ns = Math.max(1, Math.min(80, Math.ceil(角 / 0.7)));
        const 样 = 线曲线段(点们, i, Ns);
        const cum = [0];
        let 总 = 0;
        for (let k = 1; k <= Ns; k++) { 总 += K.角距(样[k - 1], 样[k]); cum.push(总); }
        const h0 = 有效.值[i], h1 = 有效.值[i + 1];
        for (let k = (i === 0 ? 0 : 1); k <= Ns; k++) {
          const f = 总 > 1e-9 ? cum[k] / 总 : k / Ns;
          const h = h0 + (h1 - h0) * f;
          if (Math.abs(h) < 50) continue;
          const [lon, lat] = 样[k];
          let cid;
          try { cid = h3.latLngToCell(lat, lon, 4); } catch (错) { continue; }
          const idx = 格网.序号.get(cid);
          if (idx === undefined || 板块[idx] < 0) continue;
          const 异 = 最近异板(idx);
          if (!异) { 内部线样本数++; continue; }
          const j = 异.idx;
          const 板A = 板块[idx], 板B = 板块[j];
          if (板A === 板B) { 内部线样本数++; continue; }
          const v = K.向量(lon, lat);
          const pA = 心向值(格网, idx), pB = 心向值(格网, j);
          let nx = pB[0] - pA[0], ny = pB[1] - pA[1], nz = pB[2] - pA[2];
          const nd = nx * v[0] + ny * v[1] + nz * v[2];
          nx -= nd * v[0]; ny -= nd * v[1]; nz -= nd * v[2];
          const nl = Math.hypot(nx, ny, nz);
          if (nl < 1e-9) continue;
          nx /= nl; ny /= nl; nz /= nl;
          const n = [nx, ny, nz];
          const t = 叉乘(v, n);
          const 目标速 = Math.max(1.5, Math.min(8, 1.2 + Math.abs(h) / 800));
          const 权重 = (0.45 + Math.min(1, Math.abs(h) / 2200)) * Math.max(0.35, 1 - 0.18 * (异.跳 - 1));
          线约束们.push({ p: v, n, t, a: 板A, b: 板B, 目标速, 权重, 高: h, 跳: 异.跳, 线序: li });
          采样约束数++;
          目标速和 += 目标速;
        }
      }
    }
    进度(请求, '边界', 0.35, '计算中', '最小二乘拟合板块欧拉运动（软约束）…', null);
    const 板数 = 板块们.length;
    const M = 板数 * 3;
    const A = new Float64Array(M * M), b = new Float64Array(M);
    const 加方程 = (项们, 目标, 权重) => {
      const w2 = 权重 * 权重;
      for (const [pi, vi] of 项们) {
        const oi = pi * 3;
        for (const [pj, vj] of 项们) {
          const oj = pj * 3;
          for (let x = 0; x < 3; x++) {
            const vx = vi[x];
            if (!vx) continue;
            for (let y = 0; y < 3; y++) A[(oi + x) * M + oj + y] += w2 * vx * vj[y];
          }
        }
        for (let x = 0; x < 3; x++) b[oi + x] += w2 * vi[x] * 目标;
      }
    };
    for (const c of 线约束们) {
      const pn = 叉乘(c.p, c.n);
      const pt = 叉乘(c.p, c.t);
      加方程([[c.a, pn], [c.b, [-pn[0], -pn[1], -pn[2]]]], c.目标速, c.权重);
      加方程([[c.a, pt], [c.b, [-pt[0], -pt[1], -pt[2]]]], 0, c.权重 * 0.22);
    }
    // 弱先验：给无约束板块一个确定性的缓和运动，避免完全静止；权重远小于线约束
    const 先验权 = 0.10;
    for (const p of 板块们) {
      const 随 = 随机源(20261222 + p.序 * 7919 + 核心板数 * 97 + 面数 * 131);
      const 向 = 随() * 360;
      const 速 = 0.7 + 随() * 1.3;
      const v = 速度向量(p.中心, 向, 速);
      p.先ω = 叉乘(p.中心, v);
      for (let c = 0; c < 3; c++) {
        const idx = p.序 * 3 + c;
        A[idx * M + idx] += 先验权 * 先验权;
        b[idx] += 先验权 * 先验权 * p.先ω[c];
      }
    }
    for (let d = 0; d < M; d++) A[d * M + d] += 1e-4;
    const 解 = 解线性组(A, b, M);
    for (const p of 板块们) {
      p.ω = [解[p.序 * 3], 解[p.序 * 3 + 1], 解[p.序 * 3 + 2]];
      const 描述 = 欧拉描述(p.ω);
      p.欧拉极 = 描述.欧拉极;
      p.角速度 = 描述.角速度;
      const 中速 = 叉乘(p.ω, p.中心);
      const 方位 = 速率方位(p.中心, 中速);
      p.中心速 = 方位.速;
      p.中心向 = 方位.向;
    }
    let 法向误差和 = 0, 切向误差和 = 0, 最大法向误差 = 0, 实际速和 = 0;
    for (const c of 线约束们) {
      const va = 叉乘(板块们[c.a].ω, c.p);
      const vb = 叉乘(板块们[c.b].ω, c.p);
      const rel = [va[0] - vb[0], va[1] - vb[1], va[2] - vb[2]];
      const an = 点乘(rel, c.n), at = 点乘(rel, c.t);
      const en = Math.abs(an - c.目标速);
      法向误差和 += en;
      if (en > 最大法向误差) 最大法向误差 = en;
      切向误差和 += Math.abs(at);
      实际速和 += an;
    }
    const 线约束统计 = {
      有效线数,
      跨板块样本数: 采样约束数,
      板块内样本数: 内部线样本数,
      平均目标汇聚: 采样约束数 ? +(目标速和 / 采样约束数).toFixed(2) : 0,
      平均实际汇聚: 采样约束数 ? +(实际速和 / 采样约束数).toFixed(2) : 0,
      平均法向偏差: 采样约束数 ? +(法向误差和 / 采样约束数).toFixed(2) : 0,
      最大法向偏差: 采样约束数 ? +最大法向误差.toFixed(2) : 0,
      平均切向偏差: 采样约束数 ? +(切向误差和 / 采样约束数).toFixed(2) : 0,
    };
    if (采样约束数 > 0) {
      阶段2冲突.push({
        级: '提示', 类: '运动软约束',
        文: '由 ' + 有效线数 + ' 条线提取 ' + 采样约束数 + ' 个跨板块样本拟合板块运动：平均目标汇聚 ' + 线约束统计.平均目标汇聚 + ' cm/年，实际平均 ' + 线约束统计.平均实际汇聚 + ' cm/年，平均法向偏差 ' + 线约束统计.平均法向偏差 + ' cm/年（最大 ' + 线约束统计.最大法向偏差 + '），切向偏差 ' + 线约束统计.平均切向偏差 + '；' + 内部线样本数 + ' 个线样本位于板块内部，按局部变形带处理。',
      });
    } else if (有效线数 > 0) {
      阶段2冲突.push({ 级: '提示', 类: '运动软约束', 文: '线约束附近没有跨板块边界样本（或在 F 面核心内部），未产生板块间运动方程；这些线按局部变形带处理。' });
    }
    if (面数 === 0) {
      阶段2冲突.push({ 级: '提示', 类: '自动板块', 文: '未绘制 F 面核心，已自动生成 ' + 板块们.length + ' 个板块，并用弱先验 + 线约束推定运动。' });
    } else if (核心板数 > 0) {
      阶段2冲突.push({ 级: '提示', 类: 'F 面核心', 文: '已把 ' + 面数 + ' 个 F 面作为大陆核心（' + 核心板数 + ' 个核心板块），并用线约束自动推导出 ' + 线侧板数 + ' 个线侧板块和 ' + 自动板块数 + ' 个背景板块；板块运动由线约束最小二乘拟合。' });
    }

    // 边界相对速度与升降累计：不同类型进入不同扩散宽度的场，避免所有边界一样宽
    进度(请求, '边界', 0.55, '计算中', '计算相邻板块相对速度与边界类型…', null);
    const U陆聚 = new Float32Array(N), U俯冲 = new Float32Array(N), U张裂 = new Float32Array(N), U走滑 = new Float32Array(N);
    const 边界类型统计 = {
      陆陆汇聚: 0, 陆洋俯冲: 0, 洋洋汇聚: 0,
      大陆张裂: 0, 洋中脊张裂: 0, 陆洋张裂: 0, 走滑: 0,
    };
    let 边界边数 = 0, 最大相对速度 = 0;
    for (let i = 0; i < N; i++) {
      const pi = 板块[i];
      const cnt = 邻数[i];
      for (let k = 1; k < cnt; k++) {
        const j = 邻接[i * 7 + k];
        if (j <= i) continue;
        const pj = 板块[j];
        if (pj === pi) continue;
        const ix = i * 3, jx = j * 3;
        let mx = 心向[ix] + 心向[jx], my = 心向[ix + 1] + 心向[jx + 1], mz = 心向[ix + 2] + 心向[jx + 2];
        const ml = Math.hypot(mx, my, mz) || 1;
        mx /= ml; my /= ml; mz /= ml;
        let nx = 心向[jx] - 心向[ix], ny = 心向[jx + 1] - 心向[ix + 1], nz = 心向[jx + 2] - 心向[ix + 2];
        const ndot = nx * mx + ny * my + nz * mz;
        nx -= ndot * mx; ny -= ndot * my; nz -= ndot * mz;
        const nl = Math.hypot(nx, ny, nz) || 1;
        nx /= nl; ny /= nl; nz /= nl;
        const tx = my * nz - mz * ny, ty = mz * nx - mx * nz, tz = mx * ny - my * nx;
        const wa = 板块们[pi].ω, wb = 板块们[pj].ω;
        const vax = wa[1] * mz - wa[2] * my, vay = wa[2] * mx - wa[0] * mz, vaz = wa[0] * my - wa[1] * mx;
        const vbx = wb[1] * mz - wb[2] * my, vby = wb[2] * mx - wb[0] * mz, vbz = wb[0] * my - wb[1] * mx;
        const rx = vax - vbx, ry = vay - vby, rz = vaz - vbz;
        const conv = rx * nx + ry * ny + rz * nz;
        const shear = rx * tx + ry * ty + rz * tz;
        const 速 = Math.hypot(rx, ry, rz);
        if (速 > 最大相对速度) 最大相对速度 = 速;
        const c = Math.max(0, conv), d = Math.max(0, -conv), s = Math.abs(shear);
        if (Math.max(c, d, s) < 0.15) continue;
        // 沿走向的确定性变化：同一条边界有的段落更强/更弱，不形成等宽等高丝带
        const 变化 = 0.62 + 0.62 * (0.5 + 0.5 * 球面噪声(mx * 2.3 + pi * 0.7, my * 2.7 + pj * 0.5, mz * 3.1));
        const 陆A = 掩膜[i] !== 0, 陆B = 掩膜[j] !== 0;
        let ui = 0, uj = 0, 类 = '', 场 = null;
        if (c >= d && c >= s) {
          if (陆A && 陆B) { 类 = '陆陆汇聚'; ui = 420 * c * 变化; uj = 420 * c * 变化; 场 = U陆聚; }
          else if (!陆A && !陆B) {
            类 = '洋洋汇聚';
            if (pi < pj) { ui = -70 * c * 变化; uj = 180 * c * 变化; } else { ui = 180 * c * 变化; uj = -70 * c * 变化; }
            场 = U俯冲;
          } else {
            类 = '陆洋俯冲';
            if (陆A) { ui = 480 * c * 变化; uj = -90 * c * 变化; } else { ui = -90 * c * 变化; uj = 480 * c * 变化; }
            场 = U俯冲;
          }
        } else if (d >= c && d >= s) {
          场 = U张裂;
          if (陆A && 陆B) { 类 = '大陆张裂'; ui = -140 * d * 变化; uj = -140 * d * 变化; }
          else if (!陆A && !陆B) { 类 = '洋中脊张裂'; ui = 120 * d * 变化; uj = 120 * d * 变化; }
          else {
            类 = '陆洋张裂';
            if (陆A) { ui = -100 * d * 变化; uj = 90 * d * 变化; } else { ui = 90 * d * 变化; uj = -100 * d * 变化; }
          }
        } else {
          类 = '走滑'; ui = 15 * s * 变化; uj = 15 * s * 变化; 场 = U走滑;
        }
        if (!类) continue;
        场[i] += ui; 场[j] += uj;
        边界边数++;
        边界类型统计[类] = (边界类型统计[类] || 0) + 1;
      }
      if ((i & 4095) === 4095 && performance.now() - 上次进度 > 60) {
        上次进度 = performance.now();
        进度(请求, '边界', 0.55 + 0.4 * (i + 1) / N, '计算中', '边界相对速度 ' + (i + 1) + '/' + N, null);
      }
    }
    分项.边界 = performance.now() - t;
    进度(请求, '边界', 1, '完成', '边界 ' + 边界边数 + ' 段；最大相对速度 ' + 最大相对速度.toFixed(1) + ' cm/年；拟合 ' + 采样约束数 + ' 样本', 分项.边界);

    /* 4. 构造升降场 U0：按边界类型分宽度扩散；线高度只作缝合带造山上限/海沟深度上限 */
    t = performance.now();
    进度(请求, '构造', 0, '计算中', '按边界类型生成不同宽度的构造带…', null);
    const 扩散 = (源, 次数) => {
      let cur = 源;
      for (let it = 0; it < 次数; it++) {
        const nxt = new Float32Array(N);
        for (let i = 0; i < N; i++) {
          const cnt = 邻数[i];
          if (cnt <= 1) { nxt[i] = cur[i]; continue; }
          let sum = 0;
          for (let k = 1; k < cnt; k++) sum += cur[邻接[i * 7 + k]];
          nxt[i] = cur[i] * 0.45 + (sum / (cnt - 1)) * 0.55;
        }
        cur = nxt;
      }
      return cur;
    };
    // 陆陆碰撞最宽（6 轮），俯冲中等（3 轮），张裂 4 轮，走滑最窄（1 轮）
    const 陆聚场 = 扩散(U陆聚, 6);
    const 俯冲场 = 扩散(U俯冲, 3);
    const 张裂场 = 扩散(U张裂, 4);
    const 走滑场 = 扩散(U走滑, 1);
    // 线高度场：正值=缝合带造山上限，负值=海沟深度上限；用 max/min 膨胀，保持峰值同时覆盖一定宽度
    let 线正高 = new Float32Array(N), 线负深 = new Float32Array(N);
    for (let i = 0; i < N; i++) {
      if (线W[i] > 0.05) {
        const avg = 线T[i] / 线W[i];
        if (avg > 50) 线正高[i] = Math.min(6500, avg);
        else if (avg < -50) 线负深[i] = Math.min(6500, -avg);
      }
    }
    for (let it = 0; it < 2; it++) {
      const 正 = 线正高.slice(), 负 = 线负深.slice();
      for (let i = 0; i < N; i++) {
        const cnt = 邻数[i];
        for (let k = 1; k < cnt; k++) {
          const j = 邻接[i * 7 + k];
          if (正[j] > 正[i]) 正[i] = 正[j];
          if (负[j] > 负[i]) 负[i] = 负[j];
        }
      }
      线正高 = 正; 线负深 = 负;
    }
    let 线引导格数 = 0, 线在核心内格数 = 0;
    const 默认上限 = 2600, 默认下限 = -2200;
    let uMin = Infinity, uMax = -Infinity;
    const cur = new Float32Array(N);
    for (let i = 0; i < N; i++) {
      let u = 陆聚场[i] + 俯冲场[i] + 张裂场[i] + 走滑场[i];
      if (陆核[i]) u *= 0.55;   // 稳定陆核近期少强烈造山，内部保持低起伏
      const cap = 线正高[i] > 30 ? 线正高[i] : 默认上限;
      const floor = 线负深[i] > 30 ? -线负深[i] : 默认下限;
      if (u >= 0) {
        const 比例 = Math.min(1.25, Math.max(0.35, cap / 2200));
        u *= 比例;
        if (u > cap) u = cap;
      } else {
        const 比例 = Math.min(1.25, Math.max(0.35, (-floor) / 1800));
        u *= 比例;
        if (u < floor) u = floor;
      }
      if (u > 3500) u = 3500; else if (u < -3500) u = -3500;
      cur[i] = u;
      if (线正高[i] > 30 || 线负深[i] > 30) {
        线引导格数++;
        if (陆核[i]) 线在核心内格数++;
      }
      if (u < uMin) uMin = u;
      if (u > uMax) uMax = u;
    }
    分项.构造 = performance.now() - t;
    进度(请求, '构造', 1, '完成', '升降范围 ' + (uMin === Infinity ? '0' : uMin.toFixed(0)) + ' ~ ' + uMax.toFixed(0) + ' m', 分项.构造);

    /* 5. 粗模预览色带与摘要 */
    t = performance.now();
    进度(请求, '粗模合并', 0, '计算中', '整理板块运动预览与摘要…', null);
    const 粗模格列 = [], 粗模带列 = [];
    for (let i = 0; i < N; i++) {
      const 带 = 粗模带索引(cur[i]);
      if (带 === 5) continue;
      粗模格列.push(格网.格们[i]);
      粗模带列.push(带);
    }
    const 粗模格Id们 = 粗模格列;
    const 粗模带们 = new Uint8Array(粗模带列);
    // 阶段 2 的 U₀ 也生成 1024×512 贴图（近零透明），主线程 WebGL 叠加层缓存绘制
    const 粗模贴图宽 = 1024, 粗模贴图高 = 512;
    const 粗模索引 = 取等距采样索引(格网, 粗模贴图宽, 粗模贴图高, 请求, '粗模合并');
    const 粗模贴图数据 = new Uint8ClampedArray(粗模贴图宽 * 粗模贴图高 * 4);
    const 粗模RGB = [
      [39, 74, 120], [58, 108, 163], [90, 143, 196], [140, 180, 219], [195, 216, 236],
      [232, 225, 212], [245, 228, 184], [239, 196, 122], [224, 154, 85], [197, 107, 65],
      [156, 62, 54], [116, 42, 52],
    ];
    for (let p = 0; p < 粗模索引.length; p++) {
      const idx = 粗模索引[p];
      if (idx < 0) continue;
      const 带 = 粗模带索引(cur[idx]);
      if (带 === 5) continue;
      const c = 粗模RGB[带], o = p * 4;
      粗模贴图数据[o] = c[0]; 粗模贴图数据[o + 1] = c[1]; 粗模贴图数据[o + 2] = c[2]; 粗模贴图数据[o + 3] = 235;
    }
    进度(请求, '粗模合并', 0.9, '计算中', '生成板块运动贴图…', null);
    const 板块摘要 = 板块们.map((p) => ({
      序: p.序, 类型: p.类型, 名: p.名, 来源: p.来源,
      欧拉极: p.欧拉极 ? [+p.欧拉极[0].toFixed(2), +p.欧拉极[1].toFixed(2)] : null,
      角速度: p.角速度,
      中心速: +(p.中心速 || 0).toFixed(2), 中心向: Math.round(p.中心向 || 0),
      格数: p.格数, 面积: +p.面积.toFixed(1),
    }));
    if (线引导格数 > 0) {
      阶段2冲突.push({
        级: '提示', 类: '线语义',
        文: '折线按缝合带/海沟处理：线轴用于推导板块运动，线高度作为附近造山上限或海沟深度上限（覆盖 ' + 线引导格数 + ' 格，其中 ' + 线在核心内格数 + ' 格在 F 面核心内），不再按固定线宽直接铺高程；山体实际宽度由边界类型与构造+侵蚀共同决定。',
      });
    }
    if (边界边数 === 0) {
      阶段2冲突.push({ 级: '提示', 类: '板块', 文: '没有检测到不同板块之间的相邻边界，构造升降场主要来自线缝合带。' });
    }
    分项.粗模合并 = performance.now() - t;
    const 阶段2摘要 = {
      耗时: +(performance.now() - 起).toFixed(1),
      板块数: 板块们.length, 核心板数, 线侧板数, 自动板块数,
      板块们: 板块摘要,
      线约束: 线约束统计,
      边界边数, 最大相对速度: +最大相对速度.toFixed(2),
      边界类型统计: { ...边界类型统计 },
      升降范围: [+uMin.toFixed(1), +uMax.toFixed(1)],
      粗模格数: 粗模格Id们.length,
      预览贴图: [粗模贴图宽, 粗模贴图高],
      线引导格数, 线在核心内格数,
      约束统计: { F面数: 面数, 线数: 约束线.length },
      分项耗时: {
        欧拉极: +分项.欧拉极.toFixed(1), 板块: +分项.板块.toFixed(1),
        边界: +分项.边界.toFixed(1), 构造: +分项.构造.toFixed(1), 粗模合并: +分项.粗模合并.toFixed(1),
      },
      冲突们: (基.摘要.冲突们 || []).concat(阶段2冲突),
    };
    进度(请求, '粗模合并', 1, '完成', '粗模预览格 ' + 粗模格Id们.length + '；板块 ' + 板块们.length, 分项.粗模合并);
    最后结果2 = { U0: cur, 板块, 陆核, 掩膜, 板块们 };
    return { 粗模格Id们, 粗模带们, 粗模贴图宽, 粗模贴图高, 粗模贴图数据, 阶段2摘要, U0: cur, 板块, 陆核, 板块们 };
  }

  /* ══ 阶段 3：实际高程（构造 + 基岩 + 软约束 + 简化水文侵蚀 + 冰盖剖面） ══ */

  function 球面噪声(x, y, z) {
    return Math.sin(3.1 * x + 2.3 * y + 0.7) * 0.42
      + Math.sin(4.7 * y - 3.9 * z + 1.3) * 0.32
      + Math.sin(5.7 * z + 4.1 * x - 0.4) * 0.26;
  }
  function 哈希3(ix, iy, iz) {
    let h = Math.imul(ix | 0, 374761393) ^ Math.imul(iy | 0, 668265263) ^ Math.imul(iz | 0, 1274126177);
    h = Math.imul(h ^ (h >>> 13), 1274126177);
    h ^= h >>> 16;
    return (h >>> 0) / 4294967296;
  }
  function 平滑阶(t) { return t * t * (3 - 2 * t); }
  function 值噪声3(x, y, z) {
    const ix = Math.floor(x), iy = Math.floor(y), iz = Math.floor(z);
    const fx = x - ix, fy = y - iy, fz = z - iz;
    const ux = 平滑阶(fx), uy = 平滑阶(fy), uz = 平滑阶(fz);
    const c000 = 哈希3(ix, iy, iz), c100 = 哈希3(ix + 1, iy, iz);
    const c010 = 哈希3(ix, iy + 1, iz), c110 = 哈希3(ix + 1, iy + 1, iz);
    const c001 = 哈希3(ix, iy, iz + 1), c101 = 哈希3(ix + 1, iy, iz + 1);
    const c011 = 哈希3(ix, iy + 1, iz + 1), c111 = 哈希3(ix + 1, iy + 1, iz + 1);
    const x00 = c000 + (c100 - c000) * ux, x10 = c010 + (c110 - c010) * ux;
    const x01 = c001 + (c101 - c001) * ux, x11 = c011 + (c111 - c011) * ux;
    const y0 = x00 + (x10 - x00) * uy, y1 = x01 + (x11 - x01) * uy;
    return (y0 + (y1 - y0) * uz) * 2 - 1;
  }
  // 球面多尺度分形噪声：旋转并倍增频率，避免陆地内部只有单一光滑色带
  function 分形噪声(x, y, z, 基频, 阶数) {
    let px = x * 基频 + 13.1, py = y * 基频 - 7.7, pz = z * 基频 + 3.3;
    let sum = 0, amp = 1, norm = 0;
    for (let o = 0; o < 阶数; o++) {
      sum += amp * 值噪声3(px, py, pz);
      norm += amp;
      const nx = px * 1.63 - py * 1.21 + 5.7;
      const ny = px * 1.21 + py * 1.63 - 4.3;
      const nz = pz * 1.97 + 8.9;
      px = nx; py = ny; pz = nz;
      amp *= 0.5;
    }
    return sum / norm;
  }

  function 计算地形场(基, 阶段2, 请求) {
    const 起 = performance.now();
    const 格网 = 基.格网;
    const N = 格网.格们.length;
    const 掩膜 = 基.掩膜;
    const U0 = 阶段2.U0;
    const 陆核 = 阶段2.陆核;
    const 邻接 = 格网.邻接, 邻数 = 格网.邻数, 心向 = 格网.心向;
    const 分项 = { 基岩: 0, 软约束: 0, 水文: 0, 裁决: 0, 高程合并: 0 };
    const 阶段3冲突 = [];
    const H = new Float32Array(N);
    let 上次进度 = 0;
    let t = performance.now();

    /* 0. 到陆地的距离（用于大陆架/陆坡；海洋也参与完整预览） */
    const 近陆步 = new Int16Array(N); 近陆步.fill(-1);
    const 陆源队 = [];
    for (let i = 0; i < N; i++) if (掩膜[i] !== 0) { 近陆步[i] = 0; 陆源队.push(i); }
    for (let head = 0; head < 陆源队.length; head++) {
      const i = 陆源队[head];
      if (近陆步[i] >= 4) continue;
      const cnt = 邻数[i];
      for (let k = 1; k < cnt; k++) {
        const j = 邻接[i * 7 + k];
        if (掩膜[j] === 0 && 近陆步[j] < 0) { 近陆步[j] = 近陆步[i] + 1; 陆源队.push(j); }
      }
    }

    /* 1. 基准面 + 多尺度起伏；U0 在下面的多轮侵蚀中按轮次加入 */
    进度(请求, '基岩', 0, '计算中', '组合陆壳/洋壳基准与多尺度球面起伏…', null);
    for (let i = 0; i < N; i++) {
      const k = i * 3;
      const x = 心向[k], y = 心向[k + 1], z = 心向[k + 2];
      const n大 = 分形噪声(x, y, z, 2.15, 4);
      const n细 = 分形噪声(x + 17.3, y - 5.9, z + 9.1, 7.8, 2);
      if (掩膜[i] === 0) {
        let h = -4400 + n大 * 250 + n细 * 95;
        if (近陆步[i] >= 1 && 近陆步[i] <= 3) h += 3350 * Math.exp(-(近陆步[i] - 1) * 1.05);
        H[i] = h;
      } else if (掩膜[i] === 2) {
        H[i] = 170 + n大 * 220 + n细 * 85;
      } else if (陆核[i]) {
        // F 面核心：稳定陆核/平原，低起伏但保留缓慢起伏，不压成同一高度
        H[i] = 120 + n大 * 240 + n细 * 95;
      } else {
        H[i] = 70 + n大 * 900 + n细 * 360;
      }
    }
    分项.基岩 = performance.now() - t;
    进度(请求, '基岩', 1, '完成', '基岩与多尺度起伏就绪（F 面核心按低起伏稳定陆核处理）', 分项.基岩);

    /* 2. 语义修正：F 面只作为稳定陆核（低起伏/低侵蚀），线高度已在阶段 2 作为造山上限；
          这里只补充造山带的高频脊谷起伏，不再把线/面高度直接刷成固定宽度地形 */
    t = performance.now();
    进度(请求, '软约束', 0, '计算中', '按陆核/造山带语义调制起伏…', null);
    for (let i = 0; i < N; i++) {
      if (U0[i] > 120 && 掩膜[i] !== 0) {
        const k = i * 3;
        const r = 1 - 2 * Math.abs(分形噪声(心向[k] * 1.9 + 3.1, 心向[k + 1] * 1.9 - 1.7, 心向[k + 2] * 1.9 + 6.2, 4.5, 3));
        H[i] += r * Math.min(420, U0[i] * 0.28);
      }
    }
    分项.软约束 = performance.now() - t;
    进度(请求, '软约束', 1, '完成', 'F 面 = 稳定陆核；山体宽度由边界类型/多轮构造与侵蚀决定', 分项.软约束);

    /* 3. 多轮“构造抬升 + 河流功率下切 + 坡面扩散”，只在普通陆地上做水文 */
    t = performance.now();
    进度(请求, '水文', 0, '计算中', '普通陆地多轮构造抬升与 Priority-Flood/D6 汇流侵蚀…', null);
    const 陆格们 = [];
    for (let i = 0; i < N; i++) if (掩膜[i] === 1) 陆格们.push(i);
    let 总下切 = 0, 下切格 = 0;
    const 侵蚀轮数 = 5;
    const 抬升份 = 1 / 侵蚀轮数;
    for (let 轮 = 0; 轮 < 侵蚀轮数; 轮++) {
      // 本轮构造抬升：陆地/海洋/冰下基岩都按构造场抬升（海洋无河流，冰盖不参与水文）
      for (let i = 0; i < N; i++) {
        const u = U0[i];
        if (!u) continue;
        if (掩膜[i] === 0) H[i] += u * 0.75 * 抬升份;
        else if (掩膜[i] === 2) H[i] += u * 0.70 * 抬升份;
        else H[i] += u * 抬升份;
      }
      if (!陆格们.length) { 进度(请求, '水文', 0.2 + 0.7 * (轮 + 1) / 侵蚀轮数, '计算中', '无普通陆地，跳过水文 ' + (轮 + 1) + '/' + 侵蚀轮数, null); continue; }
      const 填 = new Float32Array(N), 访 = new Uint8Array(N), 序 = [];
      const 堆格 = [], 堆高 = [];
      const 压 = (idx, h) => {
        let i = 堆格.length;
        堆格.push(idx); 堆高.push(h);
        while (i > 0) {
          const p = (i - 1) >> 1;
          if (堆高[p] <= h) break;
          堆格[i] = 堆格[p]; 堆高[i] = 堆高[p]; i = p;
        }
        堆格[i] = idx; 堆高[i] = h;
      };
      const 弹 = () => {
        const 顶格 = 堆格[0], 顶高 = 堆高[0];
        const 末格 = 堆格.pop(), 末高 = 堆高.pop();
        if (堆格.length) {
          let i = 0; const n = 堆格.length;
          while (true) {
            let l = i * 2 + 1, r = l + 1, s = i;
            if (l < n && 堆高[l] < 末高) s = l;
            if (r < n && 堆高[r] < (s === i ? 末高 : 堆高[s])) s = r;
            if (s === i) break;
            堆格[i] = 堆格[s]; 堆高[i] = 堆高[s]; i = s;
          }
          堆格[i] = 末格; 堆高[i] = 末高;
        }
        return [顶格, 顶高];
      };
      for (const i of 陆格们) {
        const cnt = 邻数[i];
        for (let k = 1; k < cnt; k++) {
          if (掩膜[邻接[i * 7 + k]] === 0) { 访[i] = 1; 填[i] = Math.max(H[i], 0); 压(i, 填[i]); break; }
        }
      }
      for (;;) {
        while (堆格.length) {
          const 弹项 = 弹();
          const cur = 弹项[0], hcur = 弹项[1];
          if (hcur > 填[cur] + 1e-6) continue;
          序.push(cur);
          const cnt = 邻数[cur];
          for (let k = 1; k < cnt; k++) {
            const nb = 邻接[cur * 7 + k];
            if (掩膜[nb] !== 1 || 访[nb]) continue;
            访[nb] = 1;
            填[nb] = Math.max(H[nb], hcur);
            压(nb, 填[nb]);
          }
        }
        let 再 = false;
        for (const i of 陆格们) {
          if (!访[i]) { 访[i] = 1; 填[i] = Math.max(H[i], 0); 压(i, 填[i]); 再 = true; break; }
        }
        if (!再) break;
      }
      const 位 = new Int32Array(N); 位.fill(-1);
      for (let k = 0; k < 序.length; k++) 位[序[k]] = k;
      const 接 = new Int32Array(N); 接.fill(-1);
      for (const i of 序) {
        const fi = 填[i], cnt = 邻数[i];
        let best = -1, bestH = Infinity, bestPos = Infinity;
        for (let k = 1; k < cnt; k++) {
          const j = 邻接[i * 7 + k];
          const mj = 掩膜[j];
          let hj, pos;
          if (mj === 0) { hj = 0; pos = -1; }
          else if (mj === 1) { hj = 填[j]; pos = 位[j]; if (pos < 0) continue; }
          else continue;
          const 可 = hj < fi - 1e-4 || (Math.abs(hj - fi) <= 1e-4 && pos >= 0 && pos < 位[i]);
          if (!可) continue;
          if (hj < bestH - 1e-5 || (Math.abs(hj - bestH) <= 1e-5 && pos < bestPos)) { bestH = hj; bestPos = pos; best = j; }
        }
        if (best >= 0) 接[i] = best;
      }
      const 汇 = new Float32Array(N);
      for (const i of 序) 汇[i] = 格网.面积[i];
      for (let k = 序.length - 1; k >= 0; k--) {
        const i = 序[k], r = 接[i];
        if (r >= 0 && 掩膜[r] === 1) 汇[r] += 汇[i];
      }
      for (const i of 序) {
        const r = 接[i];
        if (r < 0) continue;
        const dest = 掩膜[r] === 0 ? 0 : H[r];
        const drop = H[i] - dest;
        if (drop <= 0) continue;
        const 距 = Math.max(5, 距离km(心向, i, r));
        const slope = drop / (距 * 1000);
        const A = Math.max(1, 汇[i]);
        const 核因子 = 陆核[i] ? 0.20 : 1;
        const 切 = Math.min(drop * 0.35, 130, 24 * Math.sqrt(A / 1000) * Math.pow(Math.max(0.02, slope * 100), 0.9) * 核因子);
        if (切 > 0.05) {
          H[i] = Math.max(2, H[i] - 切);
          总下切 += 切; 下切格++;
        }
      }
      // 每轮轻度坡面扩散（只作用普通陆地内部，保持海岸线）
      const 旧H = H.slice();
      for (const i of 陆格们) {
        const cnt = 邻数[i];
        let sum = 0, n = 0;
        for (let k = 1; k < cnt; k++) {
          const j = 邻接[i * 7 + k];
          if (掩膜[j] === 1) { sum += 旧H[j]; n++; }
        }
        if (n) H[i] = Math.max(2, 旧H[i] + (陆核[i] ? 0.025 : 0.05) * (sum / n - 旧H[i]));
      }
      进度(请求, '水文', 0.15 + 0.7 * (轮 + 1) / 侵蚀轮数, '计算中', '抬升+河流下切+扩散 第 ' + (轮 + 1) + '/' + 侵蚀轮数 + ' 轮…', null);
    }
    分项.水文 = performance.now() - t;
    进度(请求, '水文', 1, '完成', '普通陆地 ' + 陆格们.length + ' 格；' + 侵蚀轮数 + ' 轮平均下切 ' + (陆格们.length ? (总下切 / 陆格们.length).toFixed(1) : '0.0') + ' m', 分项.水文);

    /* 4. 裁决：海陆硬约束 + 冰盖厚度剖面 + 目标偏差/起伏诊断 */
    t = performance.now();
    进度(请求, '裁决', 0, '计算中', '执行海陆硬约束并生成冰盖剖面…', null);
    const 冰距 = new Float32Array(N); 冰距.fill(-1);
    let 冰队列 = [], 冰格数 = 0;
    for (let i = 0; i < N; i++) {
      if (掩膜[i] !== 2) continue;
      冰格数++;
      const cnt = 邻数[i];
      let 邻非冰 = false;
      for (let k = 1; k < cnt; k++) if (掩膜[邻接[i * 7 + k]] !== 2) { 邻非冰 = true; break; }
      if (邻非冰) { 冰距[i] = 1; 冰队列.push(i); }
    }
    if (冰格数 > 0 && !冰队列.length) { for (let i = 0; i < N; i++) if (掩膜[i] === 2) { 冰距[i] = 1; 冰队列.push(i); break; } }
    for (let head = 0; head < 冰队列.length; head++) {
      const i = 冰队列[head]; const cnt = 邻数[i];
      for (let k = 1; k < cnt; k++) {
        const j = 邻接[i * 7 + k];
        if (掩膜[j] === 2 && 冰距[j] < 0) { 冰距[j] = 冰距[i] + 1; 冰队列.push(j); }
      }
    }
    let 最大冰厚 = 0;
    for (let i = 0; i < N; i++) {
      if (掩膜[i] !== 2) continue;
      const 格距 = Math.max(0, (冰距[i] < 0 ? 1 : 冰距[i]) - 1);
      const k = i * 3;
      const 噪 = 0.9 + 0.1 * 球面噪声(心向[k], 心向[k + 1], 心向[k + 2]);
      const thick = 1450 * (1 - Math.exp(-(格距 * 45) / 650)) * 噪;
      H[i] += thick;
      if (thick > 最大冰厚) 最大冰厚 = thick;
    }
    let 陆最小 = Infinity, 陆最大 = -Infinity, 洋最小 = Infinity, 洋最大 = -Infinity, 冰最小 = Infinity, 冰最大 = -Infinity;
    for (let i = 0; i < N; i++) {
      if (掩膜[i] === 0) {
        H[i] = Math.max(-7000, Math.min(-5, H[i]));
        if (H[i] < 洋最小) 洋最小 = H[i];
        if (H[i] > 洋最大) 洋最大 = H[i];
      } else if (掩膜[i] === 2) {
        H[i] = Math.max(2, Math.min(7000, H[i]));
        if (H[i] < 冰最小) 冰最小 = H[i];
        if (H[i] > 冰最大) 冰最大 = H[i];
      } else {
        H[i] = Math.max(2, Math.min(7000, H[i]));
        if (H[i] < 陆最小) 陆最小 = H[i];
        if (H[i] > 陆最大) 陆最大 = H[i];
      }
    }
    let 线偏和 = 0, 线偏数 = 0, 线偏最大 = 0;
    let 陆地起伏和 = 0, 陆地坡数 = 0;
    for (let i = 0; i < N; i++) {
      if (基.线W[i] > 0.02) {
        const T = 基.线T[i] / 基.线W[i];
        const e = Math.abs(H[i] - T);
        线偏和 += e; 线偏数++;
        if (e > 线偏最大) 线偏最大 = e;
      }
      if (掩膜[i] === 1) {
        const cnt = 邻数[i]; let 差和 = 0, 数 = 0;
        for (let k = 1; k < cnt; k++) {
          const j = 邻接[i * 7 + k];
          if (掩膜[j] === 1) { 差和 += Math.abs(H[i] - H[j]); 数++; }
        }
        if (数) { 陆地起伏和 += 差和 / 数; 陆地坡数++; }
      }
    }
    const 目标偏差 = {
      线平均偏差: 线偏数 ? +(线偏和 / 线偏数).toFixed(1) : 0,
      线最大偏差: 线偏数 ? +线偏最大.toFixed(1) : 0,
      面平均偏差: 0,
      面最大偏差: 0,
      线目标格数: 线偏数, 面目标格数: 0,
    };
    if (线偏数) {
      阶段3冲突.push({
        级: '提示', 类: '线高度上限',
        文: '线高度作为缝合带造山上限/海沟深度上限参与计算，不按固定线宽直接刷高程；与最终地形在 ' + 线偏数 + ' 格上平均偏差 ' + 目标偏差.线平均偏差 + ' m（最大 ' + 目标偏差.线最大偏差 + ' m）。',
      });
    }
    if (阶段2.阶段2摘要 && 阶段2.阶段2摘要.核心板数 > 0) {
      阶段3冲突.push({
        级: '提示', 类: '稳定陆核',
        文: 'F 面 ' + 阶段2.阶段2摘要.核心板数 + ' 个核心板块按稳定陆核处理：低构造抬升、低侵蚀、低起伏；不再用面高度把内部压成同一高度。',
      });
    }
    分项.裁决 = performance.now() - t;
    进度(请求, '裁决', 1, '完成', '海陆硬约束完成；冰盖 ' + 冰格数 + ' 格，最大冰厚 ' + 最大冰厚.toFixed(0) + ' m；陆地平均起伏 ' + (陆地坡数 ? (陆地起伏和 / 陆地坡数).toFixed(1) : '0.0') + ' m', 分项.裁决);

    /* 5. 实际高程预览：生成等距圆柱贴图（主线程用 WebGL 叠加层绘制，转动视角不需要重算） */
    t = performance.now();
    进度(请求, '高程合并', 0, '计算中', '把实际高程采样为全球预览贴图…', null);
    const 贴图宽 = 1024, 贴图高 = 512;
    const 贴图数据 = new Uint8ClampedArray(贴图宽 * 贴图高 * 4);
    const 高度图 = new Float32Array(贴图宽 * 贴图高);
    const 高程索引 = 取等距采样索引(格网, 贴图宽, 贴图高, 请求, '高程合并');
    for (let p = 0; p < 高程索引.length; p++) {
      const idx = 高程索引[p];
      高度图[p] = idx < 0 ? 0 : H[idx];
    }
    进度(请求, '高程合并', 0.76, '计算中', '生成连续色带与山体阴影…', null);
    // 平滑一份高度图用于光照（只做 shading，颜色仍按真实高程）
    const 高度糊 = new Float32Array(高度图.length);
    const 临时 = new Float32Array(高度图.length);
    for (let j = 0; j < 贴图高; j++) {
      const row = j * 贴图宽;
      for (let i = 0; i < 贴图宽; i++) {
        const l = 高度图[row + (i - 1 + 贴图宽) % 贴图宽];
        const c = 高度图[row + i];
        const r = 高度图[row + (i + 1) % 贴图宽];
        临时[row + i] = l * 0.25 + c * 0.5 + r * 0.25;
      }
    }
    for (let j = 0; j < 贴图高; j++) {
      const row = j * 贴图宽;
      const r上 = Math.max(0, j - 1) * 贴图宽;
      const r下 = Math.min(贴图高 - 1, j + 1) * 贴图宽;
      for (let i = 0; i < 贴图宽; i++) {
        高度糊[row + i] = 临时[r上 + i] * 0.25 + 临时[row + i] * 0.5 + 临时[r下 + i] * 0.25;
      }
    }
    // 连续高程色表（与原 13 档色带同一组色标，中间线性插值）
    const 色标高 = [-6500, -5000, -3000, -1100, -100, 25, 125, 350, 750, 1500, 2750, 4250, 6000];
    const 色标色 = [
      [27, 64, 92], [42, 96, 127], [71, 136, 171], [121, 180, 206], [183, 220, 232],
      [79, 138, 91], [168, 207, 142], [141, 187, 114], [216, 201, 124], [210, 166, 83],
      [185, 130, 78], [140, 90, 60], [239, 233, 219],
    ];
    const 色表 = new Uint8Array(14001 * 3);
    for (let v = -7000; v <= 7000; v++) {
      let a = 0;
      while (a < 色标高.length - 2 && v > 色标高[a + 1]) a++;
      const h0 = 色标高[a], h1 = 色标高[a + 1];
      const f = Math.max(0, Math.min(1, (v - h0) / (h1 - h0)));
      const o = (v + 7000) * 3;
      for (let c = 0; c < 3; c++) 色表[o + c] = Math.round(色标色[a][c] + (色标色[a + 1][c] - 色标色[a][c]) * f);
    }
    const 光 = 1 / 75; // 轻度山体阴影，让地形起伏更可读
    let 写2 = 0;
    for (let j = 0; j < 贴图高; j++) {
      const row = j * 贴图宽;
      const r上 = Math.max(0, j - 1) * 贴图宽;
      const r下 = Math.min(贴图高 - 1, j + 1) * 贴图宽;
      const lat = -90 + (j + 0.5) / 贴图高 * 180;
      const 经因子 = Math.max(0.15, Math.cos(lat * Math.PI / 180));
      for (let i = 0; i < 贴图宽; i++) {
        const h = 高度图[row + i];
        const ci = Math.max(0, Math.min(14000, Math.round(h) + 7000)) * 3;
        // 高度糊为像素单位的高程差（值越大越亮）；用经纬尺度归一化，避免极区噪声过大
        const dx = (高度糊[row + (i + 1) % 贴图宽] - 高度糊[row + (i - 1 + 贴图宽) % 贴图宽]) * 0.5;
        const dy = (高度糊[r下 + i] - 高度糊[r上 + i]) * 0.5;
        let shade = 1 + (dx * 0.75 - dy * 0.55) * 光 / 经因子;
        shade = Math.max(0.84, Math.min(1.16, shade));
        const o = 写2 * 4;
        贴图数据[o] = Math.max(0, Math.min(255, 色表[ci] * shade));
        贴图数据[o + 1] = Math.max(0, Math.min(255, 色表[ci + 1] * shade));
        贴图数据[o + 2] = Math.max(0, Math.min(255, 色表[ci + 2] * shade));
        贴图数据[o + 3] = 255;
        写2++;
      }
    }
    进度(请求, '高程合并', 0.9, '计算中', '生成连续高程色带与山体阴影…', null);
    let 地最小 = Math.min(陆最小, 冰最小, 洋最小, Infinity);
    let 地最大 = Math.max(陆最大, 冰最大, 洋最大, -Infinity);
    分项.高程合并 = performance.now() - t;
    const 阶段3摘要 = {
      耗时: +(performance.now() - 起).toFixed(1),
      格数: N, 格层: 4,
      实际高程范围: [Number.isFinite(地最小) ? +地最小.toFixed(1) : 0, Number.isFinite(地最大) ? +地最大.toFixed(1) : 0],
      陆地范围: Number.isFinite(陆最小) ? [+陆最小.toFixed(1), +陆最大.toFixed(1)] : null,
      海洋范围: Number.isFinite(洋最小) ? [+洋最小.toFixed(1), +洋最大.toFixed(1)] : null,
      冰盖范围: Number.isFinite(冰最小) ? [+冰最小.toFixed(1), +冰最大.toFixed(1)] : null,
      高程预览格数: N,
      预览贴图: [贴图宽, 贴图高],
      陆地起伏度: 陆地坡数 ? +(陆地起伏和 / 陆地坡数).toFixed(1) : 0,
      水文: { 侵蚀轮数, 平均下切: 陆格们.length ? +(总下切 / 陆格们.length).toFixed(1) : 0, 陆格数: 陆格们.length },
      冰盖: { 格数: 冰格数, 最大冰厚: +最大冰厚.toFixed(1) },
      目标偏差,
      软约束: { 线层: '缝合带造山上限/海沟深度上限', F面: '稳定陆核低起伏/低侵蚀，不压平' },
      分项耗时: {
        基岩: +分项.基岩.toFixed(1), 软约束: +分项.软约束.toFixed(1),
        水文: +分项.水文.toFixed(1), 裁决: +分项.裁决.toFixed(1), 高程合并: +分项.高程合并.toFixed(1),
      },
      冲突们: (阶段2.阶段2摘要.冲突们 || []).concat(阶段3冲突),
    };
    阶段3摘要.耗时 = +(performance.now() - 起).toFixed(1);
    进度(请求, '高程合并', 1, '完成', '实际高程 ' + 阶段3摘要.实际高程范围[0] + ' ~ ' + 阶段3摘要.实际高程范围[1] + ' m；贴图 ' + 贴图宽 + '×' + 贴图高, 分项.高程合并);
    最后结果3 = { H, 掩膜, 板块: 阶段2.板块, U0 };
    return { 贴图宽, 贴图高, 贴图数据, 阶段3摘要 };
  }

  async function 计算阶段2(m) {
    const 基 = await 阶段1内核(m);
    const 约束 = m.约束 && typeof m.约束 === 'object' ? m.约束 : { 线: [], 面: [] };
    const s2 = 计算板块粗模(基, 约束, m.请求);
    self.postMessage({
      类型: '完成', 请求: m.请求, 阶段: 2,
      摘要: 基.摘要, 阶段2摘要: s2.阶段2摘要,
      目标格Id们: 基.目标格Id们, 目标带们: 基.目标带们,
      粗模格Id们: s2.粗模格Id们, 粗模带们: s2.粗模带们,
      粗模贴图宽: s2.粗模贴图宽, 粗模贴图高: s2.粗模贴图高, 粗模贴图数据: s2.粗模贴图数据,
    }, [基.目标带们.buffer, s2.粗模带们.buffer, s2.粗模贴图数据.buffer]);
  }

  async function 计算阶段3(m) {
    const 基 = await 阶段1内核(m);
    const 约束 = m.约束 && typeof m.约束 === 'object' ? m.约束 : { 线: [], 面: [] };
    const s2 = 计算板块粗模(基, 约束, m.请求);
    const s3 = 计算地形场(基, s2, m.请求);
    self.postMessage({
      类型: '完成', 请求: m.请求, 阶段: 3,
      摘要: 基.摘要, 阶段2摘要: s2.阶段2摘要, 阶段3摘要: s3.阶段3摘要,
      目标格Id们: 基.目标格Id们, 目标带们: 基.目标带们,
      粗模格Id们: s2.粗模格Id们, 粗模带们: s2.粗模带们,
      粗模贴图宽: s2.粗模贴图宽, 粗模贴图高: s2.粗模贴图高, 粗模贴图数据: s2.粗模贴图数据,
      贴图宽: s3.贴图宽, 贴图高: s3.贴图高, 贴图数据: s3.贴图数据,
    }, [基.目标带们.buffer, s2.粗模带们.buffer, s2.粗模贴图数据.buffer, s3.贴图数据.buffer]);
  }

  self.onmessage = (e) => {
    const m = e.data || {};
    if (m.命令 === '阶段1' || m.命令 === '阶段2' || m.命令 === '阶段3') {
      const 算 = m.命令 === '阶段3' ? 计算阶段3 : (m.命令 === '阶段2' ? 计算阶段2 : 计算阶段1);
      Promise.resolve().then(() => 算(m)).catch((错) => {
        self.postMessage({ 类型: '错误', 请求: m.请求, 消息: String(错 && 错.message ? 错.message : 错) });
      });
      return;
    }
    if (m.命令 === '查询') {
      let 值 = null;
      try {
        if (最后结果 && 阶段1格网) {
          const id = h3.latLngToCell(m.lat, m.lon, 4);
          const idx = 阶段1格网.序号.get(id);
          if (idx !== undefined) {
            值 = {
              格子: id, 序号: idx,
              掩膜: 最后结果.掩膜[idx],
              T: 最后结果.T[idx],
              W: 最后结果.W[idx],
            };
            if (最后结果2) {
              const pi = 最后结果2.板块[idx];
              const p = 最后结果2.板块们[pi];
              值.U0 = 最后结果2.U0[idx];
              值.板块 = pi;
              值.板块名 = p ? p.名 : '';
              值.板块类型 = p ? p.类型 : '';
            }
            if (最后结果3) {
              值.H = 最后结果3.H[idx];
              值.实际高程 = 最后结果3.H[idx];
            }
          }
        }
      } catch (错) { 值 = null; }
      self.postMessage({ 类型: '查询结果', 请求: m.请求, 值 });
    }
  };
})();

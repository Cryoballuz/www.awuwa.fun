/* 地图工具 · 第 0 步内核
 *
 * 三条铁律：
 *   1. 顶点只存经纬度；投影只影响显示。
 *   2. 导入时把平面形状当作「以质心为中心的等距方位平面」贴到球面，
 *      径向角距精确保持（这也是"等距"二字的来源）。
 *   3. 贴上去之后，移动/旋转/缩放都只在球面上做等轴变换，绝不回到平面。
 *
 * 全局：window.地图内核
 */
(function (全局) {
  'use strict';

  const D2R = Math.PI / 180;
  const R2D = 180 / Math.PI;

  /* ── 球面基元 ─────────────────────────────────────────── */

  // 经纬度（度）→ 单位向量
  function 向量(λ, φ) {
    const p = φ * D2R, l = λ * D2R, cp = Math.cos(p);
    return [cp * Math.cos(l), cp * Math.sin(l), Math.sin(p)];
  }

  // 单位向量 → 经纬度（度）
  function 经纬(v) {
    const [x, y, z] = v;
    return [Math.atan2(y, x) * R2D, Math.asin(Math.max(-1, Math.min(1, z))) * R2D];
  }

  // 两点的球面角距（度）
  function 角距(a, b) {
    const va = 向量(a[0], a[1]), vb = 向量(b[0], b[1]);
    const 点 = va[0] * vb[0] + va[1] * vb[1] + va[2] * vb[2];
    return Math.acos(Math.max(-1, Math.min(1, 点))) * R2D;
  }

  // 以中心为中心、角距 δ（度）、方位角 θ（度，自北顺时针）求目标点
  function 偏移方位(中心, 角距δ, 方位θ) {
    const p1 = 中心[1] * D2R, l1 = 中心[0] * D2R;
    const δr = 角距δ * D2R, θr = 方位θ * D2R;
    const sinp2 = Math.sin(p1) * Math.cos(δr) + Math.cos(p1) * Math.sin(δr) * Math.cos(θr);
    const p2 = Math.asin(Math.max(-1, Math.min(1, sinp2)));
    const l2 = l1 + Math.atan2(
      Math.sin(θr) * Math.sin(δr) * Math.cos(p1),
      Math.cos(δr) - Math.sin(p1) * sinp2
    );
    return [规范经度(l2 * R2D), p2 * R2D];
  }

  function 规范经度(λ) {
    let x = ((λ + 180) % 360 + 360) % 360 - 180;
    if (x === -180) x = 180;
    return x;
  }

  /* ── 平面形状 → 球面（等距方位贴合） ─────────────────── */

  /**
   * @param {Array<[number,number]>} 平面点   以 (0,0) 为中心的平面坐标，单位：度
   * @param {[number,number]} 中心            目标中心经纬度
   * @param {number} 缩放                     1 平面度 = 缩放 个球面度（等比）
   * @param {number} 旋转                     度，逆时针为正
   */
  function 贴球面(平面点, 中心, 缩放, 旋转) {
    const 旋 = 旋转 * D2R;
    const cos = Math.cos(旋), sin = Math.sin(旋);

    // 用向量做，而不是「中心 + 方位角」：后者在中心正好落在极点时
    // 退化成 atan2(0, 0)，整个形状会被压成一条经线（放冰盖时会遇到）。
    const λ = 中心[0] * D2R, φ = 中心[1] * D2R;
    const 心 = 向量(中心[0], 中心[1]);
    // 该点的「正北」与「正东」切向（极点处也良定义，只要 λ 固定）
    const 北 = [-Math.cos(λ) * Math.sin(φ), -Math.sin(λ) * Math.sin(φ), Math.cos(φ)];
    const 东 = [-Math.sin(λ), Math.cos(λ), 0];

    const 出 = new Array(平面点.length);
    for (let i = 0; i < 平面点.length; i++) {
      const x = 平面点[i][0], y = 平面点[i][1];
      const rx = x * cos - y * sin;
      const ry = x * sin + y * cos;
      const ρ = Math.hypot(rx, ry) * 缩放;          // 角距（度）
      if (ρ === 0) { 出[i] = [中心[0], 中心[1]]; continue; }
      const θ = Math.atan2(rx, ry);                  // 方位角，自北顺时针（弧度）
      const c = Math.cos(ρ * D2R), s = Math.sin(ρ * D2R);
      const 向 = [
        北[0] * Math.cos(θ) + 东[0] * Math.sin(θ),
        北[1] * Math.cos(θ) + 东[1] * Math.sin(θ),
        北[2] * Math.cos(θ) + 东[2] * Math.sin(θ),
      ];
      出[i] = 经纬([
        心[0] * c + 向[0] * s,
        心[1] * c + 向[1] * s,
        心[2] * c + 向[2] * s,
      ]);
    }
    return 出;
  }

  /**
   * 贴球面的逆：球面经纬 → 平面模型坐标（合并图层时把上层顶点挪进下层坐标系）
   * @param {[number,number]} 经纬值
   * @param {[number,number]} 中心   与 贴球面 同一个中心
   * @param {number} 缩放             同一个缩放
   * @param {number} 旋转             与 贴球面 传入的同一个值（调用方传的是 -旋转）
   */
  function 反贴球面(经纬值, 中心, 缩放, 旋转) {
    const 心 = 向量(中心[0], 中心[1]);
    const v = 向量(经纬值[0], 经纬值[1]);
    const ρ = 角距(中心, 经纬值);
    if (ρ < 1e-12 || !isFinite(ρ)) return [0, 0];
    const c = Math.cos(ρ * D2R), s = Math.sin(ρ * D2R);
    const 向 = [(v[0] - 心[0] * c) / s, (v[1] - 心[1] * c) / s, (v[2] - 心[2] * c) / s];
    const λ = 中心[0] * D2R, φ = 中心[1] * D2R;
    const 北 = [-Math.cos(λ) * Math.sin(φ), -Math.sin(λ) * Math.sin(φ), Math.cos(φ)];
    const 东 = [-Math.sin(λ), Math.cos(λ), 0];
    const 余 = 向[0] * 北[0] + 向[1] * 北[1] + 向[2] * 北[2];
    const 正 = 向[0] * 东[0] + 向[1] * 东[1] + 向[2] * 东[2];
    const 半径 = ρ / Math.max(1e-12, 缩放);
    const rx = 半径 * 正, ry = 半径 * 余;
    const 旋 = 旋转 * D2R, co = Math.cos(旋), si = Math.sin(旋);
    return [rx * co + ry * si, -rx * si + ry * co];
  }

  /* ── 球面刚体变换（贴好之后的所有操作只走这里） ───────── */

  // 绕某轴旋转整个点集（轴为经纬度方向）
  function 绕轴旋转(点集, 轴经纬, 角度) {
    const 轴 = 向量(轴经纬[0], 轴经纬[1]);
    const t = 角度 * D2R, c = Math.cos(t), s = Math.sin(t);
    const [ax, ay, az] = 轴;
    return 点集.map(([λ, φ]) => {
      const v = 向量(λ, φ);
      const 点 = v[0] * ax + v[1] * ay + v[2] * az;
      const 叉 = [ay * v[2] - az * v[1], az * v[0] - ax * v[2], ax * v[1] - ay * v[0]];
      return 经纬([
        v[0] * c + 叉[0] * s + ax * 点 * (1 - c),
        v[1] * c + 叉[1] * s + ay * 点 * (1 - c),
        v[2] * c + 叉[2] * s + az * 点 * (1 - c),
      ]);
    });
  }

  // 球面上的"平移"：把 起点 挪到 终点，整块跟着刚性滑过去
  function 球面平移(点集, 起点, 终点) {
    const a = 向量(起点[0], 起点[1]), b = 向量(终点[0], 终点[1]);
    let 轴 = [a[1] * b[2] - a[2] * b[1], a[2] * b[0] - a[0] * b[2], a[0] * b[1] - a[1] * b[0]];
    const 长 = Math.hypot(...轴);
    if (长 < 1e-12) return 点集.map((p) => p.slice());
    const 轴经纬 = 经纬([轴[0] / 长, 轴[1] / 长, 轴[2] / 长]);
    const 角 = 角距(起点, 终点);
    return 绕轴旋转(点集, 轴经纬, 角);
  }

  /* ── geojson 导入与拓扑重建 ───────────────────────────── */

  /**
   * 端点吸附 + 串链接
   * @param {Array<Array<[number,number]>>} 段集  平面坐标的折线数组
   * @param {number} 容差                         吸附容差（与坐标同单位，度）
   */
  function 串接(段集, 容差) {
    // 空间哈希：按容差网格分格，找点时只查相邻 3×3 格
    // （不能用「坐标除以容差再取整」直接当键——两点跨格就吸附不上）
    const 格 = new Map();
    const 节点 = [];                 // {点, 邻接: [{段号, 端}]}
    const 格键 = (p) => `${Math.floor(p[0] / 容差)},${Math.floor(p[1] / 容差)}`;

    function 找节点(p) {
      const gx = Math.floor(p[0] / 容差), gy = Math.floor(p[1] / 容差);
      let 最近 = null, 最近距 = 容差;
      for (let dx = -1; dx <= 1; dx++) {
        for (let dy = -1; dy <= 1; dy++) {
          const 箱 = 格.get(`${gx + dx},${gy + dy}`);
          if (!箱) continue;
          for (const 序号 of 箱) {
            const q = 节点[序号].点;
            const d = Math.hypot(q[0] - p[0], q[1] - p[1]);
            if (d <= 最近距) { 最近距 = d; 最近 = 序号; }
          }
        }
      }
      return 最近;
    }

    function 登记(p, 段号, 端) {
      let 序号 = 找节点(p);
      if (序号 === null) {
        序号 = 节点.length;
        节点.push({ 点: p, 邻接: [] });
        const k = 格键(p);
        if (!格.has(k)) 格.set(k, []);
        格.get(k).push(序号);
      }
      节点[序号].邻接.push({ 段号, 端 });
      return 序号;
    }

    const 端点号 = 段集.map((段, i) => [
      登记(段[0], i, 0),
      登记(段[段.length - 1], i, 1),
    ]);

    const 已用 = new Array(段集.length).fill(false);
    const 链 = [];

    function 走(起号) {
      const 收集 = [];
      let 当前号 = 起号;
      let 守卫 = 0;
      while (守卫++ < 段集.length * 4) {
        const 候选 = 节点[当前号].邻接.filter((e) => !已用[e.段号]);
        if (!候选.length) break;
        const 用 = 候选[0];
        已用[用.段号] = true;
        const 段 = 段集[用.段号].slice();
        const 正走 = 端点号[用.段号][0] === 当前号;
        const 点列 = 正走 ? 段 : 段.reverse();
        if (收集.length) 点列.shift();
        收集.push(...点列);
        当前号 = 端点号[用.段号][正走 ? 1 : 0];
      }
      return { 点列: 收集, 结束号: 当前号, 起号 };
    }

    // 先走悬空端点（只连了一段的位置），再走剩下的环
    const 悬空 = [];
    const 普通 = [];
    节点.forEach((n, i) => (n.邻接.length === 1 ? 悬空 : 普通).push(i));
    for (const 号 of [...悬空, ...普通]) {
      if (节点[号].邻接.every((e) => 已用[e.段号])) continue;
      const r = 走(号);
      if (r.点列.length >= 2) {
        const 回环 = r.结束号 === r.起号 && 已用.filter(Boolean).length > 0;
        链.push({ 顶点: r.点列, 闭合: 回环 && r.点列.length > 2 });
      }
    }

    return 链;
  }

  /**
   * 解析 geojson
   * @returns {{链: Array<{顶点, 闭合}>, 注记点: Array<[number,number]>, 元: object}}
   */
  function 解析geojson(json) {
    // 原样解析：不合并端点、不按容差焊接，闭合只认首尾坐标完全相等。
    const 源高 = (json.properties && json.properties.height) || 0;
    const 要素 = (json.features || []);
    const 段集 = [], 注记点 = [], 面组 = [];
    const 加多边形 = (coordinates) => {
      // Polygon.coordinates 的第 0 环是外环，其余是洞；记下段集里的绝对下标。
      let 本组 = null;
      for (const 环 of coordinates || []) {
        if (!环 || 环.length < 2) continue;
        const 号 = 段集.length;
        段集.push(环.map((c) => [c[0], c[1]]));
        if (!本组) 本组 = { 外: 号, 洞: [] };
        else 本组.洞.push(号);
      }
      if (本组) 面组.push(本组);
    };
    for (const f of 要素) {
      const g = f.geometry || {};
      const p = f.properties || {};
      if (g.type === 'LineString') {
        if ((g.coordinates || []).length >= 2) 段集.push(g.coordinates.map((c) => [c[0], c[1]]));
      } else if (g.type === 'MultiLineString') {
        for (const 段 of g.coordinates || []) if (段.length >= 2) 段集.push(段.map((c) => [c[0], c[1]]));
      } else if (g.type === 'Polygon') {
        加多边形(g.coordinates);
      } else if (g.type === 'MultiPolygon') {
        for (const 多 of g.coordinates || []) 加多边形(多);
      } else if (g.type === 'Point') {
        注记点.push({ 坐标: [g.coordinates[0], g.coordinates[1]], 属性: p });
      }
    }

    // 质心 = 全部折线顶点的包围盒中心
    let minX = Infinity, minY = Infinity, maxX = -Infinity, maxY = -Infinity;
    for (const 段 of 段集) for (const [x, y] of 段) {
      if (x < minX) minX = x; if (x > maxX) maxX = x;
      if (y < minY) minY = y; if (y > maxY) maxY = y;
    }
    const cx = (minX + maxX) / 2, cy = (minY + maxY) / 2;

    const 居中 = (段) => 段.map(([x, y]) => [x - cx, y - cy]);
    const 链 = 段集.map((段) => {
      const 点 = 居中(段);
      let 闭合 = false;
      if (点.length > 2) {
        const a = 点[0], b = 点[点.length - 1];
        if (a[0] === b[0] && a[1] === b[1]) {
          点.pop();
          闭合 = 点.length > 2;
        }
      }
      return { 顶点: 点, 闭合 };
    });
    return {
      链,
      面组,
      注记点: 注记点.map((d) => ({ 坐标: [d.坐标[0] - cx, d.坐标[1] - cy], 属性: d.属性 })),
      元: {
        名称: json.name || '',
        原属性: json.properties || {},
        宽: maxX - minX,
        高: maxY - minY,
        质心: [cx, cy],
        段数: 段集.length,
        注记数: 注记点.length,
        容差像素: 0,
        度每像素: 源高 ? 1 / 源高 : null,
      },
    };
  }

  /* ── 诊断（第 0 步的验收依据） ─────────────────────────── */

  function 诊断(模型, 中心, 缩放, 旋转) {
    const 全部平面 = [];
    for (const 链 of 模型.链) 全部平面.push(...链.顶点);

    const ρ平面 = (p) => Math.hypot(p[0], p[1]) * 缩放;
    const 球 = 贴球面(全部平面, 中心, 缩放, 旋转);

    // ① 径向角距误差：平面半径 vs 球面角距（相对质心）
    let 最大误差 = 0;
    for (let i = 0; i < 全部平面.length; i++) {
      const 期 = ρ平面(全部平面[i]);
      if (期 < 1e-9) continue;
      const 实 = 角距(中心, 球[i]);
      最大误差 = Math.max(最大误差, Math.abs(实 - 期) / 期);
    }

    // ② 经度拉开：取 |x| 最大的一对顶点，赤道与当前纬度下的 Δλ 之比
    let 极远 = null, 极远径 = -1;
    for (const p of 全部平面) {
      const r = Math.hypot(p[0], p[1]);
      if (r > 极远径) { 极远径 = r; 极远 = p; }
    }
    const 对 = [极远, [-极远[0], -极远[1]]];
    const 赤 = 贴球面(对, [中心[0], 0], 缩放, 0);
    const 此 = 贴球面(对, 中心, 缩放, 0);
    const Δλ = (p) => Math.abs(((p[0][0] - p[1][0] + 540) % 360) - 180);
    const 赤Δ = Δλ(赤), 此Δ = Δλ(此);

    // ③ 面积比：球面多边形面积（闭合环）除以平面面积
    let 球面积 = 0, 平面面积 = 0;
    for (const 链 of 模型.链) {
      if (!链.闭合 || 链.顶点.length < 3) continue;
      平面面积 += 多边形面积(链.顶点) * 缩放 * 缩放;
      const 环 = 贴球面(链.顶点, 中心, 缩放, 0);
      球面积 += 球面面积(环);
    }

    return {
      顶点数: 全部平面.length,
      环数: 模型.链.filter((c) => c.闭合).length,
      开放折线数: 模型.链.filter((c) => !c.闭合).length,
      径向最大相对误差: 最大误差,
      赤道Δ经: 赤Δ,
      当前Δ经: 此Δ,
      拉开比: 赤Δ ? 此Δ / 赤Δ : null,
      理论拉开比: 1 / Math.cos(中心[1] * D2R),
      面积比: 平面面积 ? 球面积 / 平面面积 : null,
    };
  }

  function 多边形面积(点列) {
    let s = 0;
    for (let i = 0, n = 点列.length; i < n; i++) {
      const [x1, y1] = 点列[i], [x2, y2] = 点列[(i + 1) % n];
      s += x1 * y2 - x2 * y1;
    }
    return Math.abs(s) / 2;
  }

  // 球面多边形面积（度²），用球面过剩
  function 球面面积(点列) {
    let s = 0;
    for (let i = 0, n = 点列.length; i < n; i++) {
      const [λ1, φ1] = 点列[i], [λ2, φ2] = 点列[(i + 1) % n];
      s += (λ2 - λ1) * D2R * (2 + Math.sin(φ1 * D2R) + Math.sin(φ2 * D2R));
    }
    return Math.abs(s / 2) * R2D * R2D;
  }

  全局.地图内核 = {
    D2R, R2D, 向量, 经纬, 角距, 偏移方位, 规范经度,
    贴球面, 反贴球面, 绕轴旋转, 球面平移, 串接, 解析geojson, 诊断,
  };
})(typeof window !== 'undefined' ? window : globalThis);

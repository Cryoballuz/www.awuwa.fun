/* 地图工具 · 阶段 1 格网并行子线程
 *
 * 由 js/地形计算Worker.js 按 H3 res4 格序号分块启动；每个子线程只计算自己那一段
 * 格心/面积/邻接，使用本地 h3-js 与 核心.js，不访问网络或服务器。
 * 邻接结果返回全局格序号，边距由主计算线程合并后统一计算。
 */
importScripts('../vendor/h3-js.umd.js', './核心.js');
(function () {
  'use strict';
  const K = self.地图内核;
  const h3 = self.h3;
  let 格们 = null;
  let 序号 = null;

  function 准备() {
    if (格们) return;
    格们 = [];
    for (const 根 of h3.getRes0Cells()) 格们.push(...h3.cellToChildren(根, 4));
    序号 = new Map();
    for (let i = 0; i < 格们.length; i++) 序号.set(格们[i], i);
  }

  function 算分块(m) {
    const 起 = performance.now();
    准备();
    const 开始 = m.开始, 结束 = Math.min(m.结束, 格们.length);
    const 数 = Math.max(0, 结束 - 开始);
    const 心纬 = new Float32Array(数), 心经 = new Float32Array(数), 心向 = new Float32Array(数 * 3);
    const 面积 = new Float32Array(数);
    const 邻接 = new Int32Array(数 * 7);
    邻接.fill(-1);
    const 邻数 = new Uint8Array(数);
    let 上次报 = 0;
    for (let li = 0; li < 数; li++) {
      const i = 开始 + li;
      const id = 格们[i];
      const [lat, lng] = h3.cellToLatLng(id);
      心纬[li] = lat; 心经[li] = lng;
      const v = K.向量(lng, lat);
      心向[li * 3] = v[0]; 心向[li * 3 + 1] = v[1]; 心向[li * 3 + 2] = v[2];
      面积[li] = h3.cellArea(id, 'km2');
      邻接[li * 7] = i;
      let cnt = 1;
      for (const nid of h3.gridDisk(id, 1)) {
        if (nid === id) continue;
        const j = 序号.get(nid);
        if (j === undefined) continue;
        邻接[li * 7 + cnt] = j;
        cnt++;
      }
      邻数[li] = cnt;
      if ((li & 2047) === 2047 || li === 数 - 1) {
        const 完成 = li + 1;
        if (完成 - 上次报 >= 2048 || 完成 === 数) {
          上次报 = 完成;
          self.postMessage({ 类型: '子进度', 任务: m.任务, 完成, 总数: 数 });
        }
      }
    }
    self.postMessage({
      类型: '子结果', 任务: m.任务, 开始, 结束, 耗时: +(performance.now() - 起).toFixed(1),
      心纬, 心经, 心向, 面积, 邻接, 邻数,
    }, [心纬.buffer, 心经.buffer, 心向.buffer, 面积.buffer, 邻接.buffer, 邻数.buffer]);
  }

  self.onmessage = (e) => {
    const m = e.data || {};
    if (m.命令 === '格网分块') {
      try { 算分块(m); }
      catch (错) {
        self.postMessage({ 类型: '子错误', 任务: m.任务, 消息: String(错 && 错.message ? 错.message : 错) });
      }
    }
  };
})();

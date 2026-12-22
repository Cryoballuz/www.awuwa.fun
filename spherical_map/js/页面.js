/* 地图工具 · 第 1 步：六种投影、视图平移缩放、轨迹球地球仪
   约定：
   - 模型只存经纬度；投影只影响显示。
   - 平板类投影：视图中心 (经度/纬度) + 倍率，画面按「中心落到画布中央」摆放。
   - 地球仪：用四元数保存相机朝向（世界→相机），拖动就是绕屏幕轴转，能越过极点。
*/
(function () {
  'use strict';
  const 地图脚本版本 = '20261222-53';
  window.__地图脚本版本 = 地图脚本版本;
  const K = window.地图内核;
  const D2R = Math.PI / 180, R2D = 180 / Math.PI;

  const 画布 = document.getElementById('画布');
  const 上 = 画布.getContext('2d');
  const 套索画布 = document.getElementById('套索画布');
  const 套索上 = 套索画布 ? 套索画布.getContext('2d') : null;
  const 地形画布 = document.getElementById('地形画布');
  const 地形上 = 地形画布 ? 地形画布.getContext('2d') : null;
  const 地形交互画布 = document.getElementById('地形交互画布');
  const 地形交互上 = 地形交互画布 ? 地形交互画布.getContext('2d') : null;
  const 地形预览画布 = document.getElementById('地形预览画布');
  const 地形提示 = document.getElementById('地形顶栏');
  const 地形高度 = document.getElementById('地形高度');
  const 地形高度值 = document.getElementById('地形高度值');
  const 地形高度色 = document.getElementById('地形高度色');
  const 阶段1工具 = document.getElementById('地形预览工具');
  const 阶段1预览钮 = null;   // 目标高程预览只保留调试接口，不再作为主界面按钮
  const 阶段2运动钮 = document.getElementById('地形运动钮');
  const 阶段3高程钮 = document.getElementById('地形高程钮');
  const 阶段1状态 = document.getElementById('地形预览状态');
  const 阶段1报告钮 = document.getElementById('地形冲突钮');
  const 阶段1报告面板 = document.getElementById('地形冲突面板');
  const 阶段1报告列表 = document.getElementById('地形冲突列表');
  const 阶段1报告关 = document.getElementById('地形冲突关');
  const 阶段1进度遮罩 = document.getElementById('地形进度遮罩');
  const 阶段1进度条 = document.getElementById('地形进度条');
  const 阶段1进度百分比 = document.getElementById('地形进度百分比');
  const 阶段1进度已用 = document.getElementById('地形进度已用');
  const 阶段1进度格数 = document.getElementById('地形进度格数');
  const 阶段1进度运行 = document.getElementById('地形进度运行');
  const 阶段1进度表体 = document.getElementById('地形进度表体');
  const 阶段1进度日志 = document.getElementById('地形进度日志');
  const 阶段1进度取消钮 = document.getElementById('地形进度取消');
  const 阶段1进度完成钮 = document.getElementById('地形进度完成');
  const 顶栏 = document.querySelector('header.条');
  // 防旧实验/旧缓存留下的反相或差异混合：套索层必须是普通透明覆盖层。
  if (套索画布) {
    套索画布.style.setProperty('filter', 'none', 'important');
    套索画布.style.setProperty('mix-blend-mode', 'normal', 'important');
  }
  const 舞台 = document.querySelector('.舞台');
  const 空态 = document.getElementById('空态');
  const 诊断栏 = document.getElementById('诊断');
  const 文件 = document.getElementById('文件');
  const 投影选择 = document.getElementById('投影');
  const 经度框 = document.getElementById('经度');
  const 纬度框 = document.getElementById('纬度');
  const 角径框 = document.getElementById('角径');
  const 旋转框 = document.getElementById('旋转');
  const 弯曲框 = document.getElementById('弯曲');
  const 底图画布 = document.getElementById('底图');
  const 加号 = document.getElementById('加号');
  const 浮窗 = document.getElementById('浮窗');
  const 浮窗关 = document.getElementById('浮窗关');
  const 底图文件 = document.getElementById('底图文件');
  const 底图透明 = document.getElementById('底图透明');   // 本轮先不提供滑块，可能为 null
  const 底图明度 = document.getElementById('底图明度');
  const 底图清除 = document.getElementById('底图清除');
  const 倍率框 = document.getElementById('倍率');
  const 测距浮窗 = document.getElementById('测距浮窗');
  const 测距值 = document.getElementById('测距值');

  const 配色 = {
    画布: '#e6e1d3', 纸: '#F5EFE0', 墨: '#3A342A', 墨淡: '#756C5D', 线: '#E2D9C4', 强调: '#9a2f29',
    陆面: 'rgba(154, 47, 41, 0.05)', 球面: 'rgba(255, 255, 255, 0.6)',
    遮罩色: '#9a2f29', 遮罩透明: 0.30,
  };

  /* 画布配色直接读 CSS 变量：切换主题后刷一次并重绘，界面与画布就不会两套色 */
  function 色带透明(十六, a) {
    const m = /^#?([0-9a-f]{6})$/i.exec(String(十六 || '').trim());
    if (!m) return 十六;
    const n = parseInt(m[1], 16);
    return 'rgba(' + ((n >> 16) & 255) + ', ' + ((n >> 8) & 255) + ', ' + (n & 255) + ', ' + a + ')';
  }

  // GL 直显的球体底色/经纬网需要数值 RGBA；配色串可能是 #hex / rgb() / rgba()。
  function 取颜色RGBA(串, 兜底) {
    const s = String(串 || '').trim();
    const m = /^rgba?\(([^)]+)\)$/i.exec(s);
    if (m) {
      const 部 = m[1].split(',').map((x) => Number(x.trim()));
      if (部.length < 3 || !部.slice(0, 3).every(Number.isFinite)) return 兜底;
      const a = 部.length > 3 && Number.isFinite(部[3]) ? 部[3] : 1;
      return [部[0] / 255, 部[1] / 255, 部[2] / 255, Math.max(0, Math.min(1, a))];
    }
    const h = /^#?([0-9a-f]{3}|[0-9a-f]{6})$/i.exec(s);
    if (!h) return 兜底;
    const t = h[1].length === 3 ? h[1].split('').map((c) => c + c).join('') : h[1];
    const n = parseInt(t, 16);
    return [((n >> 16) & 255) / 255, ((n >> 8) & 255) / 255, (n & 255) / 255, 1];
  }

  // 套索轨迹直接按当前 CSS 变量取色：即使配色缓存尚未刷新，也不会先用默认红色画一帧。
  function 取当前遮罩色() {
    // 四套主题里只有 sepia 用红遮罩；paper / auto / dark 都是钢蓝。
    // 不再从 getComputedStyle 读，避免 Firefox 在主题样式尚未刷新时把 auto 读回默认红。
    const 主题 = document.documentElement.dataset.theme || 'sepia';
    return (主题 === 'paper' || 主题 === 'auto' || 主题 === 'dark') ? '#2f60bf' : '#9a2f29';
  }

  function 地形网格色() {
    // 深色主题的强调色 #7FA8D9 在灰度画面上偏浅；地图网格改用纸白主题的深蓝。
    const 主题 = document.documentElement.dataset.theme || 'sepia';
    return 主题 === 'sepia' ? '#9a2f29' : '#2f60bf';
  }

  function 刷配色() {
    const 根 = document.documentElement;
    const 取 = (名) => getComputedStyle(根).getPropertyValue(名).trim();
    // 画布那套颜色固定，只跟图布/图线/图墨走；强调色仍跟主题（选中框、高亮）
    配色.画布 = 取('--图布') || 配色.画布;
    配色.纸 = 取('--图纸') || 配色.纸;
    配色.墨 = 取('--图墨') || 配色.墨;
    配色.墨淡 = 取('--图淡') || 配色.墨淡;
    配色.线 = 取('--图线') || 配色.线;
    配色.强调 = 取('--强调') || 配色.强调;
    配色.遮罩色 = 取('--遮罩色') || 配色.遮罩色;
    const 遮罩透 = Number(取('--遮罩透明'));
    配色.遮罩透明 = isFinite(遮罩透) && 遮罩透 > 0 ? 遮罩透 : 0.30;
    配色.陆面 = 色带透明(配色.墨, 0.06);
    配色.球面 = 'rgba(255, 255, 255, 0.55)';
  }

  /* 数字框右侧 22px 是自绘的 ▲▼（原生步进器已隐藏），点上半加、下半减 */
  function 装数字步进() {
    for (const 框 of document.querySelectorAll('.参 input[type="number"]')) {
      框.addEventListener('pointerdown', (e) => {
        const r = 框.getBoundingClientRect();
        if (e.clientX < r.right - 22) return;
        e.preventDefault();
        if (e.clientY < r.top + r.height / 2) 框.stepUp(); else 框.stepDown();
        框.dispatchEvent(new Event('input', { bubbles: true }));
        框.dispatchEvent(new Event('change', { bubbles: true }));
      });
    }
  }

  const 投影表 = [
    { 名: '等距', 球: false, 造: () => d3.geoEquirectangular() },
    { 名: '墨卡托', 球: false, 造: () => d3.geoMercator() },
    { 名: 'Robinson', 球: false, 造: () => d3.geoRobinson() },
    { 名: 'Mollweide', 球: false, 造: () => d3.geoMollweide() },
    { 名: '平等地球', 球: false, 造: () => d3.geoEqualEarth() },
    { 名: '地球仪', 球: true, 造: () => d3.geoOrthographic() },
  ];

  const 默认摆位 = () => ({ 经度: 0, 纬度: 0, 角径: 8, 旋转: 0, 弯曲: 0 });

  /*
    图层：每个导入的对象（以后还有画出来的线/面）就是一层，各自带自己的摆位。
    `参数` 始终指向「当前选中层」的摆位对象——顶栏那五个数字框改的就是它，
    所以老代码里凡是读 `参数.xxx` 的地方都不用动。
  */
  let 图层表 = [];
  let 图层组们 = [];   // [{ id:'G1', 名:'分组 1', 收起:false }]
  let 组菜单组 = null;   // 当前右键打开菜单的组 id
  let 选中层 = null;
  let 层号 = 1;
  let 洋葱皮 = false;
  let 参数 = 默认摆位();
  const 视图 = { 经度: 0, 纬度: 0, 倍率: 1 };
  // 低倍率下整幅世界缩小，地名文字会挤成一团；统一从 0.5× 起才显示。
  const 地名显示倍率下限 = 0.5;
  function 地名可见() { return 视图.倍率 >= 地名显示倍率下限; }

  /* ── 自动地形模式：固定 H3 res 4 + 可扩展的约束框架 ── */
  let 地形模式 = false;
  let 地形工具 = '无';               // '无' | '线' | '面' | '擦'
  let 地形草稿 = null;               // { 型: '线'|'面', 点: [[经,纬], ...] }
  // 线项：{ 点: [[经,纬], ...], 高: [(number|null), ...] }，高只存手动设置点，null=未设/插值
  // 面项：{ 点: [[经,纬], ...], 高: [...] }，同时作为阶段 2 的大陆核心（克拉通）种子
  let 地形约束 = { 线: [], 面: [] };
  let 地形版本 = 0;                  // 约束数据版本，留给后续自动生成与缓存判断
  let 地形悬停格 = null;
  let 地形指针 = null;               // 指针处的世界经纬，用于画线预览
  let 地形指针屏 = null;             // 指针屏幕坐标，用于橡皮圈/高度弹窗
  let 地形擦除 = null;               // { 按下, 改过 }：一次擦除笔画的状态
  let 地形悬停点 = null;             // { 型:'线'|'面', 形, 点 }：空闲模式下吸附到的约束顶点
  let 地形点拖拽 = null;             // { 型, 形, 点, 指针, 改过 }：左键拖动约束顶点
  let 地形高度拖拽 = null;           // { 型, 形, 点, 指针, 起Y, 起高, 原高, 原本显式, 当前高, 显式, 改过 }
  const 地形历史上限 = 100;
  let 地形历史栈 = [];              // 地形模式专用撤回栈：只存约束快照
  let 地形历史位 = -1;

  /* ── 阶段 1/2/3：主线程只做底面提取/预览/界面；重计算在本地 Web Worker（js/地形计算Worker.js） ── */
  let 阶段1结果 = null;
  let 阶段1结果序号 = 0;
  let 阶段2结果序号 = 0;
  let 阶段1预览开 = false;
  let 阶段1预览缓存 = { 键: '', 位图: null, 格数: 0 };
  let 阶段1预览待键 = '';
  let 阶段1预览计时 = 0;
  let 阶段1计算中 = false;
  let 阶段1状态文 = '';
  let 阶段1工人 = null;
  let 阶段1当前请求 = null;        // { 请求, resolve, reject }
  let 阶段1请求号 = 0;
  let 阶段1查询号 = 0;
  const 阶段1查询待 = new Map();
  let 阶段1步骤状态 = [];
  let 阶段1进度开始 = 0;
  let 阶段1进度计时 = 0;
  let 阶段1进度完成 = false;
  let 阶段1当前步骤定义 = [];
  let 阶段2结果 = null;
  
  let 阶段2预览开 = false;
  let 阶段2预览缓存 = { 键: '', 位图: null, 格数: 0 };
  let 阶段2预览待键 = '';
  let 阶段2预览计时 = 0;
  let 阶段3结果 = null;
  let 阶段3结果序号 = 0;
  let 阶段3预览开 = false;
  let 阶段3预览缓存 = { 键: '', 位图: null, 格数: 0 };
  let 阶段3预览待键 = '';
  let 阶段3预览计时 = 0;
  const 阶段1步骤定义 = [
    { 键: '格网', 名: '构建 H3 res4 格网（中心/面积/邻接）', 权重: 0.60 },
    { 键: '掩膜', 名: '读取已有面并生成海陆/冰盖掩膜', 权重: 0.06 },
    { 键: '线', 名: '折线截断与高斯核目标场', 权重: 0.10 },
    { 键: '面', 名: '面内部离散 Laplace 调和场（SOR）', 权重: 0.16 },
    { 键: '合并', 名: '合并目标场与预览色带', 权重: 0.08 },
  ];
  const 阶段2步骤定义 = [
    { 键: '格网', 名: '构建 H3 res4 格网（中心/面积/邻接）', 权重: 0.33 },
    { 键: '掩膜', 名: '读取已有面并生成海陆/冰盖掩膜', 权重: 0.033 },
    { 键: '线', 名: '折线截断与目标参考场', 权重: 0.055 },
    { 键: '面', 名: '面内部离散 Laplace 调和目标场', 权重: 0.088 },
    { 键: '合并', 名: '合并目标参考场', 权重: 0.044 },
    { 键: '欧拉极', 名: '读取 F 面核心与线约束', 权重: 0.03 },
    { 键: '板块', 名: '划分板块：F 面核心 + 自动种子生长', 权重: 0.16 },
    { 键: '边界', 名: '沿线匹配板块并拟合运动（软约束）', 权重: 0.15 },
    { 键: '构造', 名: '生成构造升降场 U₀（按边界类型分宽度）', 权重: 0.09 },
    { 键: '粗模合并', 名: '整理板块运动预览与摘要', 权重: 0.02 },
  ];
  const 阶段3步骤定义 = [
    { 键: '格网', 名: '构建 H3 res4 格网（中心/面积/邻接）', 权重: 0.26 },
    { 键: '掩膜', 名: '读取已有面并生成海陆/冰盖掩膜', 权重: 0.02 },
    { 键: '线', 名: '折线截断与目标参考场', 权重: 0.03 },
    { 键: '面', 名: '面内部离散 Laplace 调和目标场', 权重: 0.04 },
    { 键: '合并', 名: '合并目标参考场', 权重: 0.03 },
    { 键: '欧拉极', 名: '读取 F 面核心与线约束', 权重: 0.02 },
    { 键: '板块', 名: '划分板块：F 面核心 + 自动种子生长', 权重: 0.09 },
    { 键: '边界', 名: '沿线匹配板块并拟合运动（软约束）', 权重: 0.07 },
    { 键: '构造', 名: '生成构造升降场 U₀（按边界类型分宽度）', 权重: 0.05 },
    { 键: '粗模合并', 名: '整理板块运动摘要', 权重: 0.01 },
    { 键: '基岩', 名: '组合陆壳/洋壳基准、U₀ 与球面噪声', 权重: 0.08 },
    { 键: '软约束', 名: '按 F 面稳定陆核与线高度上限调制起伏', 权重: 0.06 },
    { 键: '水文', 名: '多轮构造抬升 + Priority-Flood/D6 河流下切/扩散', 权重: 0.15 },
    { 键: '裁决', 名: '海陆硬约束与冰盖厚度剖面', 权重: 0.05 },
    { 键: '高程合并', 名: '整理实际高程预览与摘要', 权重: 0.04 },
  ];
  // 阶段 2 构造升降场预览色带：负值蓝（沉降/海沟），正值黄橙红（抬升/造山）
  const 阶段2色带 = [
    { 上: -800, 色: '#274a78' },
    { 上: -500, 色: '#3a6ca3' },
    { 上: -250, 色: '#5a8fc4' },
    { 上: -100, 色: '#8cb4db' },
    { 上: -20, 色: '#c3d8ec' },
    { 上: 20, 色: '#e8e1d4' },
    { 上: 100, 色: '#f5e4b8' },
    { 上: 250, 色: '#efc47a' },
    { 上: 500, 色: '#e09a55' },
    { 上: 1000, 色: '#c56b41' },
    { 上: 2000, 色: '#9c3e36' },
    { 上: Infinity, 色: '#742a34' },
  ];
  function 阶段2带索引(值) {
    const v = Number(值);
    for (let i = 0; i < 阶段2色带.length; i++) if (v < 阶段2色带[i].上) return i;
    return 阶段2色带.length - 1;
  }
  let 地形显示全部网格 = false;       // 默认只画悬停格；K 键切换全部 res4 网格
  let 地形网格缓存 = { 键: '', 位图: null, 格数: 0 };
  let 地形网格待键 = '';
  let 地形网格计时 = 0;
  const 地形擦半径 = 25;              // 橡皮擦命中顶点的屏幕半径（CSS px），为初版 10px 的 2.5 倍
  const 地形吸附半径 = 11;            // 空闲模式下折线顶点吸附/拾取半径（CSS px）
  const 地形高度下限 = -7000, 地形高度上限 = 7000;
  const 地形高度拖拽步 = 20;          // 右键上下拖动 1 CSS px 改变 20m
  const 地形线默认色 = '#8a8782';      // 未设任何高程时的线/点中灰
  const 地形点默认色 = '#8a8a8a';
  // 高程色带（仅用于显示；数据始终是精确米值）。与旧手动设色色带一致。
  const 地形高度色带 = [
    { 高: -6000, 名: '<-6000m', 色: '#1B405C' },
    { 高: -4000, 名: '-6000~-4000m', 色: '#2A607F' },
    { 高: -2000, 名: '-4000~-2000m', 色: '#4788AB' },
    { 高: -200, 名: '-2000~-200m', 色: '#79B4CE' },
    { 高: 0, 名: '-200~0m', 色: '#B7DCE8' },
    { 高: 50, 名: '0~50m', 色: '#4F8A5B' },
    { 高: 200, 名: '50~200m', 色: '#A8CF8E' },
    { 高: 500, 名: '200~500m', 色: '#8DBB72' },
    { 高: 1000, 名: '500~1000m', 色: '#D8C97C' },
    { 高: 2000, 名: '1000~2000m', 色: '#D2A653' },
    { 高: 3500, 名: '2000~3500m', 色: '#B9824E' },
    { 高: 5000, 名: '3500~5000m', 色: '#8C5A3C' },
    { 高: Infinity, 名: '>5000m', 色: '#EFE9DB' },
  ];
  const 地形高度色带RGB = 地形高度色带.map((带) => {
    const s = String(带.色).replace('#', '');
    return [parseInt(s.slice(0, 2), 16), parseInt(s.slice(2, 4), 16), parseInt(s.slice(4, 6), 16)];
  });
  function 地形高度带索引(值) {
    const v = Number(值);
    for (let i = 0; i < 地形高度色带.length; i++) {
      if (v < 地形高度色带[i].高) return i;
    }
    return 地形高度色带.length - 1;
  }
  function 地形高度颜色(值) {
    return 地形高度色带[地形高度带索引(值)].色;
  }
  function 地形高度钳制(值) {
    return Math.max(地形高度下限, Math.min(地形高度上限, Number(值)));
  }
  function 地形高度取十位(值) {
    const n = Math.round(Number(值) / 10) * 10;
    return Object.is(n, -0) ? 0 : n;
  }
  let 投影项 = 投影表[0];
  let 模型 = null;
  let 投影 = null;
  // 每次重建投影都换一代，供底图/屏幕缓存判断“投影对象已经换过”。
  let 投影代 = 0;
  let 偏移 = { x: 0, y: 0 };
  let 球四元数 = [1, 0, 0, 0];
  let 指针 = null;
  let 容差像素 = 2;
  let 拖拽 = null;
  let 空格按下 = false;
  // 重定心节流：同一时间只挂一个 1 秒计时器，最多每秒改一次坐标原点。
  let 重定心计时 = 0;
  const 重定心待 = new Set();
  let 上次重定心 = 0;
  let 屏幕形状 = [];   // 用于命中判定的屏幕多边形/折线；按命中签名懒重建
  let 屏幕形状脏 = true;
  let 屏幕形状签 = '';   // 构建屏幕形状时的视图/图层签名
  let 滚轮活跃到 = 0;    // 滚轮后一小段时间内跳过 hover 命中
  let 上次指针 = null, 上次Shift = false;
  // hover 光标的最终结果按“坐标 + 命中签名”缓存；80ms 只是尾随合并窗口，不再按纯时间返回旧位置。
  const 悬停 = { 有效: false, 有: false, px: 0, py: 0, 签: '', 时: -1e9, 定时: 0, 待: null, 地名: null };
  let 上次命中重建 = -1e9, 命中重建数 = 0;

  /* ── 可配置快捷键 ── */
  const 快捷存储键 = 'awuwa-map-shortcuts';
  const 工具快捷动作 = [
    { 键: '工具选择', 工具: '选择', 组: '工具', 名: '选择工具', 默认: ['Q'] },
    { 键: '工具顶点', 工具: '顶点', 组: '工具', 名: '顶点工具', 默认: ['M'] },
    { 键: '工具线', 工具: '线', 组: '工具', 名: '线工具', 默认: ['L'] },
    { 键: '工具面', 工具: '面', 组: '工具', 名: '面工具', 默认: ['F', 'Shift+F'] },
    { 键: '工具绘制', 工具: '绘制', 组: '工具', 名: '绘制工具', 默认: ['N'] },
    { 键: '工具橡皮', 工具: '擦除', 组: '工具', 名: '橡皮工具', 默认: ['E'] },
    { 键: '工具地点', 工具: '地点', 组: '工具', 名: '地点工具', 默认: ['X'] },
    { 键: '工具测距', 工具: '测距', 组: '工具', 名: '测距工具', 默认: ['R'] },
  ];
  const 快捷动作表 = [
    ...工具快捷动作,
    { 键: '导入导出', 组: '面板', 名: '打开导入 / 导出', 默认: ['P'] },
    { 键: '左拨面板', 组: '面板', 名: '左拨面板', 默认: ['-'] },
    { 键: '右拨面板', 组: '面板', 名: '右拨面板', 默认: ['='] },
    { 键: '撤销', 组: '编辑', 名: '撤销', 默认: ['Ctrl+Z'] },
    { 键: '重做', 组: '编辑', 名: '重做', 默认: ['Ctrl+Shift+Z', 'Ctrl+Y'] },
    { 键: '删除选中', 组: '编辑', 名: '删除选中', 默认: ['Delete', 'Backspace'] },
    { 键: '橡皮缩小', 组: '橡皮', 名: '橡皮缩小', 默认: ['['] },
    { 键: '橡皮放大', 组: '橡皮', 名: '橡皮放大', 默认: [']'] },
  ];
  function 默认快捷表() {
    const 表 = {};
    for (const a of 快捷动作表) 表[a.键] = a.默认.slice();
    return 表;
  }

  function 读快捷表() {
    const 表 = 默认快捷表();
    try {
      const 存 = JSON.parse(localStorage.getItem(快捷存储键) || 'null');
      if (存 && typeof 存 === 'object') {
        for (const a of 快捷动作表) {
          const v = 存[a.键];
          if (Array.isArray(v) && v.length) {
            const 好 = v.filter((x) => typeof x === 'string' && x.trim()).map((x) => x.trim());
            if (好.length) 表[a.键] = 好;
          }
        }
      }
    } catch (错) { /* 存储损坏时用默认 */ }
    // 旧版本把 Shift+F 当成独立套索工具；它现在合并在面工具里。
    // 只要面工具仍使用 F，就补上 Shift+F 作为同一个动作的别名。
    if (Array.isArray(表.工具面) && 表.工具面.includes('F') && !表.工具面.includes('Shift+F')) {
      表.工具面.push('Shift+F');
    }
    return 表;
  }

  let 快捷键表 = 读快捷表();
  let 快捷键草稿 = null;
  let 快捷键录制 = null;   // { 动作, 序号 }

  function 帮助开着() {
    const el = document.getElementById('帮助浮窗');
    return !!(el && !el.hidden);
  }

  function 快捷事件名(e) {
    const k = e && e.key;
    if (!k || /^(Control|Shift|Alt|Meta|AltGraph|CapsLock|Dead|Unidentified)$/.test(k)) return null;
    const 段 = [];
    if (e.ctrlKey || e.metaKey) 段.push('Ctrl');
    if (e.altKey) 段.push('Alt');
    if (e.shiftKey) 段.push('Shift');
    let 键 = k === ' ' ? 'Space' : k;
    if (键.length === 1) 键 = 键.toUpperCase();
    段.push(键);
    return 段.join('+');
  }

  function 匹配快捷键(动作键, e) {
    const 绑 = 快捷键表[动作键] || [];
    const 事件 = 快捷事件名(e);
    if (!事件) return false;
    if (绑.includes(事件)) return true;
    // 老习惯：不用按 Shift 的 -/= 和按 Shift 得到的 _/+ 都认。
    if (!e.ctrlKey && !e.metaKey && !e.altKey) {
      if (e.key === '_' && 绑.includes('-')) return true;
      if (e.key === '+' && 绑.includes('=')) return true;
    }
    return false;
  }

  const 快捷键保留键 = new Set([
    'Escape', 'Tab', 'Enter', 'Space', '?',
    'W', 'S', 'A', 'D', 'J', 'K',
    'ArrowLeft', 'ArrowRight', 'ArrowUp', 'ArrowDown',
    'F1', 'F5', 'F11', 'F12',
  ]);

  function 快捷键可用(绑) {
    const i = 绑.lastIndexOf('+');
    const 键 = i >= 0 ? 绑.slice(i + 1) : 绑;
    return !!键 && !快捷键保留键.has(键);
  }

  function 快捷键冲突(绑, 动作键, 序号) {
    for (const a of 快捷动作表) {
      const 们 = 快捷键草稿 && 快捷键草稿[a.键] ? 快捷键草稿[a.键] : 快捷键表[a.键] || [];
      for (let i = 0; i < 们.length; i++) {
        if (a.键 === 动作键 && i === 序号) continue;
        if (们[i] === 绑) return a.名;
      }
    }
    return null;
  }

  /* ── 全局设定 ── */
  const 设置存储键 = 'awuwa-map-settings';
  const 显示数值项 = [
    '对象中心位置', '缩放倍率',
    '顶点数', '环数', '开放折线数', '注记点数', '地点数', '面积',
    '吸附', '视图中心', '指针位置',
  ];
  const 最小字号倍率 = 0.25, 最大字号倍率 = 4;

  function 规范字号倍率(v) {
    const n = Number(v);
    return isFinite(n) && n > 0 ? Math.round(Math.max(最小字号倍率, Math.min(最大字号倍率, n)) * 100) / 100 : 1;
  }
  function 规范网层(v) {
    return v === '顶' || v === '关' ? v : '底';
  }

  // 本初子午线偏移：正数表示本初子午线在画布中心右侧，负数在左侧。
  // 它只是一个经度标注原点：所有几何仍按原来的内部经度绘制，画面不会移动。
  function 规范子午线偏移(v) {
    const n = Number(v);
    return isFinite(n) ? Math.round(K.规范经度(n) * 1000000) / 1000000 : 0;
  }

  function 默认全局设定() {
    const 显示 = {};
    for (const 键 of 显示数值项) 显示[键] = true;
    return { 半径: 6371, 本初子午线偏移: 0, 吸附: 2, 字号: 1, 网层: '底', 显示 };
  }

  function 读全局设定() {
    const 设定 = 默认全局设定();
    try {
      const 存 = JSON.parse(localStorage.getItem(设置存储键) || 'null');
      if (存 && typeof 存 === 'object') {
        const 半径 = Number(存.半径);
        if (isFinite(半径) && 半径 > 0) 设定.半径 = 半径;
        if (存.本初子午线偏移 !== undefined) 设定.本初子午线偏移 = 规范子午线偏移(存.本初子午线偏移);
        const 吸附 = Number(存.吸附);
        if (isFinite(吸附) && 吸附 >= 0.5 && 吸附 <= 50) 设定.吸附 = 吸附;
        const 字号 = Number(存.字号);
        if (isFinite(字号) && 字号 >= 最小字号倍率 && 字号 <= 最大字号倍率) 设定.字号 = 规范字号倍率(字号);
        设定.网层 = 规范网层(存.网层);
        if (存.显示 && typeof 存.显示 === 'object') {
          for (const 键 of 显示数值项) {
            if (typeof 存.显示[键] === 'boolean') 设定.显示[键] = 存.显示[键];
          }
          // 兼容上一版误写的「视图重心」设置。
          if (typeof 存.显示.视图重心 === 'boolean' && typeof 存.显示.视图中心 !== 'boolean') {
            设定.显示.视图中心 = 存.显示.视图重心;
          }
        }
      }
    } catch (错) { /* 存储损坏时用默认 */ }
    return 设定;
  }

  let 全局设定 = 读全局设定();
  容差像素 = 全局设定.吸附;
  const 面面积缓存 = { 键: '', 值: null };

  function 子午线偏移值() {
    return 规范子午线偏移(全局设定.本初子午线偏移);
  }
  // 内部经度（画面坐标）↔ 用户经度（设置里看到的真实经度）。
  // 渲染、拾取、H3、底图、PNG 全部继续用内部经度，所以改设置不会移动任何东西。
  function 显示经度值(λ) {
    const n = Number(λ);
    return isFinite(n) ? K.规范经度(n - 子午线偏移值()) : n;
  }
  function 内部经度值(λ) {
    const n = Number(λ);
    return isFinite(n) ? K.规范经度(n + 子午线偏移值()) : n;
  }

  function 保存全局设定() {
    try { localStorage.setItem(设置存储键, JSON.stringify(全局设定)); } catch (错) { /* 隐私模式只本次生效 */ }
  }

  function 设置开着() {
    const el = document.getElementById('设置浮窗');
    return !!(el && !el.hidden);
  }

  // 每帧分项计时（只读写普通数字，开销可忽略；供 window.__性能 与探针定位瓶颈）
  const 性能计 = { 签: 0, 线建: 0, 框: 0, 命: 0, GPU: 0, 合: 0, 诊: 0, 点投: 0, 点画: 0, 点可见: 0, 点总: 0, 找点: 0, 找吸: 0, 块框: 0, 点球建: 0, 网建: 0, 模网建: 0, 平投: 0, 平中: 0, 平未: 0, 平点: 0, 平简: 0, 原中: 0, 原未: 0, 球填: 0, 球组: 0 };
  // 几何版本：WeakMap 按模型对象记 {编号, 版本}。编号用于命中签名，防止撤销后
  // 新模型也是版本 0、与旧模型的签名碰撞；版本只在点/链/级色/面组等真正改动时递增。
  const 模型信息 = new WeakMap();
  const 源失配 = new WeakSet();   // 模型已改过，不能再用原始 GeoJSON 源重建
  let 模型序号 = 0;
  function 取模型信息(模) {
    let 项 = 模型信息.get(模);
    if (!项) { 项 = { 编号: ++模型序号, 版本: 0, 总点: 0, 总点版本: -1 }; 模型信息.set(模, 项); }
    return 项;
  }
  function 取几何版本(模) { return 取模型信息(模).版本; }
  function 标几何脏(模) {
    if (!模) return;
    取模型信息(模).版本++;
    源失配.add(模);
  }
  // 顶点总数按几何版本缓存：低倍率 画顶点 不再每帧遍历所有链头。
  function 取总点(模) {
    if (!模) return 0;
    const 信息 = 取模型信息(模);
    if (信息.总点版本 !== 信息.版本) {
      let n = 0;
      for (const 链 of 模.环 || []) n += 链.length;
      for (const 链 of 模.开线 || []) n += 链.length;
      信息.总点 = n;
      信息.总点版本 = 信息.版本;
    }
    return 信息.总点;
  }
  // 模型坐标 bbox：只随几何版本失效，与摆位/角径/明度无关。选中框、旋转中心共用。
  const 框缓存 = new WeakMap();
  function 模型框(模) {
    if (!模) return null;
    const t框 = performance.now();
    const 信息 = 取模型信息(模);
    const 旧 = 框缓存.get(模);
    if (旧 && 旧.编号 === 信息.编号 && 旧.版本 === 信息.版本) {
      性能计.框 += performance.now() - t框;
      return 旧.盒;
    }
    let x0 = Infinity, y0 = Infinity, x1 = -Infinity, y1 = -Infinity;
    for (const 链 of (模.环 || []).concat(模.开线 || [])) {
      for (const [x, y] of 链) {
        if (x < x0) x0 = x;
        if (y < y0) y0 = y;
        if (x > x1) x1 = x;
        if (y > y1) y1 = y;
      }
    }
    const 盒 = isFinite(x0) ? [x0, y0, x1, y1] : null;
    框缓存.set(模, { 编号: 信息.编号, 版本: 信息.版本, 盒 });
    性能计.框 += performance.now() - t框;
    return 盒;
  }
  let 选中 = false;    // 当前是否选中了这个对象（暂时只有一个对象）
  let 手柄 = null;     // 选中框的屏幕几何：{框, 角点[], 旋点}
  let dpr = Math.min(window.devicePixelRatio || 1, 2);
  // GPU 底图默认开启；?render=cpu 可强制回到旧的逐帧 CPU 网格，便于对照和排错。
  const 禁用GPU底图 = new URLSearchParams(location.search).get('render') === 'cpu';
  // 排错开关：?cull=0 关闭整层视口裁剪，方便对照高倍率下缺失/多画的图层。
  const 禁用层裁剪 = new URLSearchParams(location.search).get('cull') === '0';
  // 排错开关：?chunk=0 只关闭大层空间分块，整层裁剪仍生效。
  const 禁用分块 = new URLSearchParams(location.search).get('chunk') === '0';
  // 平面层框裁剪默认关闭，?planecull=1 可手动开启；?planecache=0 关闭平面屏幕片缓存。
  // 平面逐层包围盒裁剪默认关闭：原始投影坐标缓存后，逐点投影已很便宜，
  // 逐层重算屏幕框反而比直接让 Canvas 裁掉屏外路径更贵。保留开关做诊断对照。
  const 平面层裁剪 = new URLSearchParams(location.search).get('planecull') === '1';
  const 禁用平面屏缓存 = new URLSearchParams(location.search).get('planecache') === '0';
  // 平面低倍率屏幕空间抽稀：默认 0.5px；?planelod=0 关闭，或传数字覆盖。
  // 只在 3x 以下启用，避免高倍率下 RDP 本身成为成本。
  const 平面简化像素 = (() => {
    const 值 = new URLSearchParams(location.search).get('planelod');
    if (值 === '0') return 0;
    const 数 = Number(值);
    return Number.isFinite(数) && 数 > 0 ? 数 : 0.5;
  })();
  const 平面简化止倍 = 3;
  const 面框开关 = new URLSearchParams(location.search).get('facescissor') === '1';
  const GL上限dpr = (() => {
    const 值 = new URLSearchParams(location.search).get('gldpr');
    if (值 == null) return 2;
    const 数 = Number(值);
    return Number.isFinite(数) && 数 > 0 ? Math.min(2, 数) : 2;
  })();
  // 地球仪的面/线 GL 画布直接作为 DOM 图层显示：省掉每帧两次全画布
  // WebGL→Canvas2D drawImage。图片层、CPU 回退或运行中失败会自动退回旧路径；
  // ?gldirect=0 可强制关闭做对照。
  const GL直显开关 = new URLSearchParams(location.search).get('gldirect') !== '0';
  // 平面悬停/点击重建复用绘制阶段的完整屏幕点；?hitcache=0 关闭做对照。
  const 禁用命中屏缓存 = new URLSearchParams(location.search).get('hitcache') === '0';
  // 平面问题面组的 d3 球面填色；?seamfill=0 可回退旧路径做对照。
  const 禁用球面填色 = new URLSearchParams(location.search).get('seamfill') === '0';
  let 直显层 = null;
  let 直显禁用 = false;
  function 装直显层() {
    if (!GL直显开关 || 直显层 || !舞台 || !画布) return;
    const 面布 = window.面 && window.面.可用 ? window.面.画布 : null;
    const 线布 = window.矢量 && window.矢量.可用 ? window.矢量.画布 : null;
    if (!面布 || !线布) return;
    for (const [布, 名] of [[面布, '直显面'], [线布, '直显线']]) {
      布.id = 名;
      布.classList.add('GL直显层');
      布.setAttribute('aria-hidden', 'true');
      // 关键定位也写内联：开发预览可能出现“新 JS + 旧 CSS”，旧 CSS 没有
      // .GL直显层，画布会按 width/height 属性的 3840px 参与普通文档流，
      // 看起来像第二个错位的球。内联后不再依赖 CSS 是否刷新。
      布.style.position = 'absolute';
      布.style.inset = '0';
      布.style.top = '0';
      布.style.right = '0';
      布.style.bottom = '0';
      布.style.left = '0';
      布.style.display = 'block';
      布.style.width = '100%';
      布.style.height = '100%';
      布.style.pointerEvents = 'none';
      布.style.background = 'transparent';
      布.style.visibility = 'hidden';
      舞台.insertBefore(布, 画布);
    }
    直显层 = { 面: 面布, 线: 线布 };
  }
  function 设直显可见(可见) {
    if (!直显层) return;
    const 值 = 可见 ? 'visible' : 'hidden';
    if (直显层.面.style.visibility !== 值) 直显层.面.style.visibility = 值;
    if (直显层.线.style.visibility !== 值) 直显层.线.style.visibility = 值;
  }
  装直显层();
  const 探针模式 = new URLSearchParams(location.search).get('probe');
  const 探针开 = 探针模式 === '1' || 探针模式 === 'full';
  let 探针 = null;
  const 探针跳过 = { 地名: false, 注记: false, 网: false, 面填充: false, 线描边: false };
  const 开关掩码 =
    (禁用GPU底图 ? 1 : 0) |
    (禁用层裁剪 ? 2 : 0) |
    (禁用分块 ? 4 : 0) |
    (平面层裁剪 ? 8 : 0) |
    (禁用平面屏缓存 ? 16 : 0) |
    (平面简化像素 > 0 ? 32 : 0) |
    (new URLSearchParams(location.search).get('perf') === '1' ? 64 : 0) |
    (探针开 ? 128 : 0) |
    (面框开关 ? 256 : 0) |
    (GL上限dpr < 2 ? 512 : 0) |
    (GL直显开关 ? 1024 : 0) |
    (禁用命中屏缓存 ? 2048 : 0) |
    (!禁用球面填色 ? 4096 : 0);
  let 切换代 = 0;
  const 切换日志 = [];
  let 上帧结束 = 0;
  let 球底图签 = '';
  let 平面底图签 = '';

  /* ══ 四元数与矩阵 ══════════════════════════════════════ */

  function 四元数乘(a, b) {
    const [aw, ax, ay, az] = a, [bw, bx, by, bz] = b;
    return [
      aw * bw - ax * bx - ay * by - az * bz,
      aw * bx + ax * bw + ay * bz - az * by,
      aw * by - ax * bz + ay * bw + az * bx,
      aw * bz + ax * by - ay * bx + az * bw,
    ];
  }

  function 轴角四元数(轴, 角) {
    const 长 = Math.hypot(轴[0], 轴[1], 轴[2]) || 1;
    const s = Math.sin(角 / 2);
    return [Math.cos(角 / 2), (轴[0] / 长) * s, (轴[1] / 长) * s, (轴[2] / 长) * s];
  }

  function 四元数转矩阵(q) {
    const [w, x, y, z] = q;
    const n = Math.hypot(w, x, y, z) || 1;
    const W = w / n, X = x / n, Y = y / n, Z = z / n;
    return [
      [1 - 2 * (Y * Y + Z * Z), 2 * (X * Y - W * Z), 2 * (X * Z + W * Y)],
      [2 * (X * Y + W * Z), 1 - 2 * (X * X + Z * Z), 2 * (Y * Z - W * X)],
      [2 * (X * Z - W * Y), 2 * (Y * Z + W * X), 1 - 2 * (X * X + Y * Y)],
    ];
  }

  // 旋转矩阵（行是相机 X/Y/Z 轴的世界向量）→ 四元数。
  // 直接从「相机 X=中心、Y=东、Z=北」的基构造，避免两级增量旋转在
  // 西半球/南半球选出相反的滚转分支。
  function 矩阵到四元数(M) {
    const m00 = M[0][0], m01 = M[0][1], m02 = M[0][2];
    const m10 = M[1][0], m11 = M[1][1], m12 = M[1][2];
    const m20 = M[2][0], m21 = M[2][1], m22 = M[2][2];
    const 迹 = m00 + m11 + m22;
    let w, x, y, z;
    if (迹 > 0) {
      const s = Math.sqrt(迹 + 1) * 2;
      w = 0.25 * s;
      x = (m21 - m12) / s;
      y = (m02 - m20) / s;
      z = (m10 - m01) / s;
    } else if (m00 > m11 && m00 > m22) {
      const s = Math.sqrt(1 + m00 - m11 - m22) * 2;
      w = (m21 - m12) / s;
      x = 0.25 * s;
      y = (m01 + m10) / s;
      z = (m02 + m20) / s;
    } else if (m11 > m22) {
      const s = Math.sqrt(1 + m11 - m00 - m22) * 2;
      w = (m02 - m20) / s;
      x = (m01 + m10) / s;
      y = 0.25 * s;
      z = (m12 + m21) / s;
    } else {
      const s = Math.sqrt(1 + m22 - m00 - m11) * 2;
      w = (m10 - m01) / s;
      x = (m02 + m20) / s;
      y = (m12 + m21) / s;
      z = 0.25 * s;
    }
    const 长 = Math.hypot(w, x, y, z) || 1;
    return [w / 长, x / 长, y / 长, z / 长];
  }

  // 矩阵 → d3 的 rotate 三元组 [λ, φ, γ]（角度制）
  function 矩阵取欧拉(M) {
    const γ = Math.asin(Math.max(-1, Math.min(1, M[2][1])));
    const cγ = Math.cos(γ);
    let λ, φ;
    if (Math.abs(cγ) > 1e-6) {
      φ = Math.atan2(-M[2][0], M[2][2]);
      λ = Math.atan2(-M[1][2], M[0][2]);
    } else {
      // 滚转到 ±90°：λ 与 φ 耦合，退化时把 φ 归零
      φ = 0;
      λ = Math.atan2(M[1][0], M[0][0]);
    }
    return [λ * R2D, φ * R2D, γ * R2D];
  }

  // 相机 X 轴在世界里的方向 → 就是画面正中心那个点
  function 球心方向() {
    const M = 四元数转矩阵(球四元数);
    return [M[0][0], M[0][1], M[0][2]];
  }

  // 让画面中心对准 (λ, φ)，且不滚转（北极朝上）
  function 设球中心(λ, φ) {
    const 心 = K.向量(λ, φ);
    const 经 = λ * D2R;
    const 东 = [-Math.sin(经), Math.cos(经), 0];
    // 相机的 X 轴对准中心，Y 轴朝东，Z 轴朝北；Z = X × Y。
    // 直接构造旋转矩阵，避免「先转到中心再绕 X 修正滚转」在部分经度选错分支。
    const 北 = [
      心[1] * 东[2] - 心[2] * 东[1],
      心[2] * 东[0] - 心[0] * 东[2],
      心[0] * 东[1] - 心[1] * 东[0],
    ];
    球四元数 = 矩阵到四元数([心, 东, 北]);
    同步球视图();
  }

  function 同步球视图() {
    const 心 = 球心方向();
    const 经纬 = K.经纬(心);
    视图.经度 = 经纬[0];
    视图.纬度 = 经纬[1];
  }

  // 屏幕上的鼠标位置 → 相机空间单位向量。
  // 投影里 .rotate([0,0,视图.转角]) 会把画面整体转过 转角°，所以先把屏幕偏移旋回来；
  // 不这么做的话，用 a/d 转过地球之后再用鼠标拖，拖动方向会沿用未转的角度（用户报的 bug）。
  function 屏幕球向量(px, py) {
    const R = 球基准() * 视图.倍率;
    let dx = px - 画布.width / dpr / 2;
    let dy = py - 画布.height / dpr / 2;
    const a = (视图.转角 || 0) * Math.PI / 180;
    if (a) {
      const c = Math.cos(a), s2 = Math.sin(a);
      const x = dx * c - dy * s2, y = dx * s2 + dy * c;
      dx = x; dy = y;
    }
    return 相机向量(dx, dy, R);
  }

  // 屏幕像素 → 相机空间的单位向量（球面点）
  function 相机向量(dx, dy, R) {
    let r = Math.hypot(dx, dy) / R;
    if (r > 1) { dx /= r; dy /= r; r = 1; }
    const x = Math.sqrt(Math.max(0, 1 - r * r));
    return [x, dx / R, -dy / R];
  }

  // 把单位向量 a 转到 b 的四元数
  function 从向量到向量(a, b) {
    const 叉 = [a[1] * b[2] - a[2] * b[1], a[2] * b[0] - a[0] * b[2], a[0] * b[1] - a[1] * b[0]];
    const 叉长 = Math.hypot(叉[0], 叉[1], 叉[2]);
    const 点 = Math.max(-1, Math.min(1, a[0] * b[0] + a[1] * b[1] + a[2] * b[2]));
    if (叉长 < 1e-9) {
      if (点 > 0) return [1, 0, 0, 0];
      return 轴角四元数([0, 0, 1], Math.PI);
    }
    return 轴角四元数(叉, Math.atan2(叉长, 点));
  }

  /* ══ 画布与投影 ════════════════════════════════════════ */

  function 尺寸() {
    return [画布.width / dpr, 画布.height / dpr];
  }

  // 平板类：倍率 1 时整幅世界正好塞进画布
  function 基准() {
    const [宽, 高] = 尺寸();
    return 0.94 * Math.min(宽 / (2 * Math.PI), 高 / Math.PI);
  }

  // 球类：倍率 1 时整颗球塞进画布
  function 球基准() {
    const [宽, 高] = 尺寸();
    return 0.42 * Math.min(宽, 高);
  }

  function 建投影() {
    投影代++;
    const [宽, 高] = 尺寸();
    if (投影项.球) {
      // 不用 d3 的 rotate：我们自己按四元数把点转到「相机坐标系」，
      // 投影只负责球面 → 平面。少一层欧拉角约定，就没有符号对不上的问题。
      投影 = 投影项.造()
        .scale(球基准() * 视图.倍率)
        .rotate([0, 0, 视图.转角 || 0])
        .translate([宽 / 2, 高 / 2])
        .clipAngle(90);
      return;
    }
    const 比例 = 基准() * 视图.倍率;
    投影 = 投影项.造().scale(比例).translate([0, 0]);
    const 心 = 投影([视图.经度, 视图.纬度]) || [0, 0];
    投影.translate([宽 / 2 - 心[0], 高 / 2 - 心[1]]);
    // 平面链缓存使用 raw(scale=1) * 比例 + 平移；与上面的投影是同一变换。
    平面比例 = 比例;
    平面平移 = [宽 / 2 - 心[0], 高 / 2 - 心[1]];
  }

  function 适配内部() {
    const 框 = 舞台.getBoundingClientRect();
    const 宽 = Math.max(1, Math.round(框.width)), 高 = Math.max(1, Math.round(框.height));
    dpr = Math.min(window.devicePixelRatio || 1, 2);
    画布.style.width = 宽 + 'px';
    画布.style.height = 高 + 'px';
    画布.width = Math.round(宽 * dpr);
    画布.height = Math.round(高 * dpr);
    底图画布.style.width = 宽 + 'px';
    底图画布.style.height = 高 + 'px';
    底图画布.width = Math.round(宽 * dpr);
    底图画布.height = Math.round(高 * dpr);
    if (套索画布 && 套索上) {
      套索画布.style.width = 宽 + 'px';
      套索画布.style.height = 高 + 'px';
      套索画布.width = Math.round(宽 * dpr);
      套索画布.height = Math.round(高 * dpr);
      套索上.setTransform(dpr, 0, 0, dpr, 0, 0);
      套索上.clearRect(0, 0, 宽, 高);
    }
    if (地形画布 && 地形上) {
      地形画布.style.width = 宽 + 'px';
      地形画布.style.height = 高 + 'px';
      地形画布.width = Math.round(宽 * dpr);
      地形画布.height = Math.round(高 * dpr);
      地形上.setTransform(dpr, 0, 0, dpr, 0, 0);
      地形上.clearRect(0, 0, 宽, 高);
    }
    if (地形交互画布 && 地形交互上) {
      地形交互画布.style.width = 宽 + 'px';
      地形交互画布.style.height = 高 + 'px';
      地形交互画布.width = Math.round(宽 * dpr);
      地形交互画布.height = Math.round(高 * dpr);
      地形交互上.setTransform(dpr, 0, 0, dpr, 0, 0);
      地形交互上.clearRect(0, 0, 宽, 高);
    }
    if (地形预览画布) {
      地形预览画布.style.width = 宽 + 'px';
      地形预览画布.style.height = 高 + 'px';
      地形预览画布.width = Math.round(宽 * dpr);
      地形预览画布.height = Math.round(高 * dpr);
    }
    地形网格缓存 = { 键: '', 位图: null, 格数: 0 };
    地形网格待键 = '';
    if (地形网格计时) { clearTimeout(地形网格计时); 地形网格计时 = 0; }
    if (阶段1预览计时) { clearTimeout(阶段1预览计时); 阶段1预览计时 = 0; 阶段1预览待键 = ''; }
    阶段1预览缓存 = { 键: '', 位图: null, 格数: 0 };
    if (阶段2预览计时) { clearTimeout(阶段2预览计时); 阶段2预览计时 = 0; 阶段2预览待键 = ''; }
    阶段2预览缓存 = { 键: '', 位图: null, 格数: 0 };
    if (阶段3预览计时) { clearTimeout(阶段3预览计时); 阶段3预览计时 = 0; 阶段3预览待键 = ''; }
    阶段3预览缓存 = { 键: '', 位图: null, 格数: 0 };
    地形悬停格 = null;
    套索已画 = 0;
    套索画长 = 0;
    if (套索待画) { cancelAnimationFrame(套索待画); 套索待画 = 0; }
    上.setTransform(dpr, 0, 0, dpr, 0, 0);
    建投影();
    画();
  }

  /* ══ 自动地形模式（第 0 步）：灰度底图 + 固定 H3 res 4 参考网格 + 约束工具框架 ══ */
  const 地形固定层 = 4;               // 自动地形统一使用 H3 res 4，不再随缩放切级
  const 地形网格显示边像素 = 8;        // 网格边长不足 8px 时只画悬停格，不画满屏网格
  const 地形地球半径 = 6371.0088;
  const 地形边长 = 22.6063794;        // H3 res 4 平均六边形边长（km）
  const 地形约束色 = '#b23a2b';
  const 地形面填色 = 'rgba(178, 58, 43, 0.10)';

  function 地形可用() {
    return !!(window.h3 && 地形画布 && 地形上);
  }

  function 地形经纬有效(经纬) {
    return !!(经纬 && isFinite(经纬[0]) && isFinite(经纬[1]) && Math.abs(经纬[1]) <= 90);
  }

  function 地形经纬可见(经, 纬) {
    if (!投影项.球) return true;
    try { return K.角距(K.经纬(球心方向()), [经, 纬]) <= 90.0001; } catch (错) { return false; }
  }

  function 地形屏幕到经纬(px, py) {
    let 经纬 = null;
    try { 经纬 = 反投([px, py]); } catch (错) { 经纬 = null; }
    if (!地形经纬有效(经纬)) return null;
    if (!地形经纬可见(经纬[0], 经纬[1])) return null;
    return [K.规范经度(经纬[0]), 经纬[1]];
  }

  function 地形经纬到屏(经纬) {
    if (!地形经纬可见(经纬[0], 经纬[1])) return null;
    try {
      const p = 经纬到屏幕(经纬);
      return p && isFinite(p[0]) && isFinite(p[1]) ? p : null;
    } catch (错) { return null; }
  }

  // 球面两点间按大圆插值：只用于显示，存储的约束仍然只有用户点下的顶点经纬度。
  function 地形测地线(a, b) {
    const va = K.向量(a[0], a[1]), vb = K.向量(b[0], b[1]);
    const 点 = Math.max(-1, Math.min(1, va[0] * vb[0] + va[1] * vb[1] + va[2] * vb[2]));
    const 角 = Math.acos(点);
    if (角 < 1e-9) return [[a[0], a[1]], [b[0], b[1]]];
    const 数 = Math.max(1, Math.min(180, Math.ceil(角 * R2D)));
    const sin = Math.sin(角);
    const 出 = [];
    for (let i = 0; i <= 数; i++) {
      const t = i / 数;
      const wa = Math.sin((1 - t) * 角) / sin, wb = Math.sin(t * 角) / sin;
      const ll = K.经纬([
        va[0] * wa + vb[0] * wb,
        va[1] * wa + vb[1] * wb,
        va[2] * wa + vb[2] * wb,
      ]);
      出.push([K.规范经度(ll[0]), ll[1]]);
    }
    return 出;
  }

  function 地形加密折线(点们, 闭合 = false) {
    const 出 = [];
    if (!点们 || !点们.length) return 出;
    for (let i = 0; i < 点们.length; i++) {
      const 下 = i + 1 < 点们.length ? 点们[i + 1] : (闭合 ? 点们[0] : null);
      if (!出.length) 出.push([点们[i][0], 点们[i][1]]);
      if (!下) break;
      const 段 = 地形测地线(点们[i], 下);
      for (let k = 1; k < 段.length; k++) 出.push(段[k]);
    }
    return 出;
  }

  /* ── 折线曲线与高程插值（只用于线；面仍是多边形直边） ── */

  function 地形向量弦长(a, b) {
    return Math.hypot(a[0] - b[0], a[1] - b[1], a[2] - b[2]);
  }

  // 球面非均匀 Catmull-Rom（三次 Hermite）：穿过所有控制点；端点按直线切线收束。
  // 采样返回经纬度，仅用于显示/弧长插值，不写回数据。
  function 地形线曲线段(点们, i, 采样数) {
    const n = Math.max(2, Math.round(采样数) || 2);
    const A = 点们[i], B = 点们[i + 1];
    const v1 = K.向量(A[0], A[1]), v2 = K.向量(B[0], B[1]);
    const v0 = i > 0 ? K.向量(点们[i - 1][0], 点们[i - 1][1]) : null;
    const v3 = i + 2 < 点们.length ? K.向量(点们[i + 2][0], 点们[i + 2][1]) : null;
    const d12 = 地形向量弦长(v1, v2);
    let m1, m2;
    if (v0) {
      const d01 = 地形向量弦长(v0, v1);
      const k = d12 / Math.max(1e-12, d01 + d12);
      m1 = [(v2[0] - v0[0]) * k, (v2[1] - v0[1]) * k, (v2[2] - v0[2]) * k];
    } else {
      m1 = [v2[0] - v1[0], v2[1] - v1[1], v2[2] - v1[2]];
    }
    if (v3) {
      const d23 = 地形向量弦长(v2, v3);
      const k = d12 / Math.max(1e-12, d12 + d23);
      m2 = [(v3[0] - v1[0]) * k, (v3[1] - v1[1]) * k, (v3[2] - v1[2]) * k];
    } else {
      m2 = [v2[0] - v1[0], v2[1] - v1[1], v2[2] - v1[2]];
    }
    const 出 = [];
    for (let j = 0; j <= n; j++) {
      const u = j / n, u2 = u * u, u3 = u2 * u;
      const h00 = 2 * u3 - 3 * u2 + 1;
      const h10 = u3 - 2 * u2 + u;
      const h01 = -2 * u3 + 3 * u2;
      const h11 = u3 - u2;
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

  // 控制点沿平滑曲线的累计弧长（度），用于高程的弧长线性插值。
  function 地形线弧长们(点们) {
    const s = [0];
    if (!点们 || 点们.length < 2) return s;
    for (let i = 0; i < 点们.length - 1; i++) {
      const 样 = 地形线曲线段(点们, i, 12);
      let d = 0;
      for (let k = 1; k < 样.length; k++) d += K.角距(样[k - 1], 样[k]);
      s.push(s[s.length - 1] + d);
    }
    return s;
  }

  // 每条线的高程求值：
  // 无手动点 → 全部 0m（显示中灰）；一个手动点 → 全线同高；
  // 多个手动点 → 相邻手动点之间按弧长线性插值，首尾之外沿用最近手动点高度。
  // 返回值里的 显式[] 只标记“手动设置”的点（用于点中心着色），插值点不是显式。
  function 地形线有效高程们(项) {
    const 点们 = 项 && Array.isArray(项.点) ? 项.点 : [];
    const 高们 = 项 && Array.isArray(项.高) ? 项.高 : [];
    const n = 点们.length;
    const 显式 = new Array(n).fill(false);
    const 值 = new Array(n).fill(0);
    const 锚 = [];
    for (let i = 0; i < n; i++) {
      const h = 高们[i];
      if (h !== null && h !== undefined && isFinite(Number(h))) {
        显式[i] = true;
        值[i] = 地形高度钳制(Number(h));
        锚.push(i);
      }
    }
    if (!锚.length) return { 值, 显式, 有锚: false, 锚 };
    if (锚.length === 1) {
      值.fill(值[锚[0]]);
      return { 值, 显式, 有锚: true, 锚 };
    }
    const s = 地形线弧长们(点们);
    const 首 = 锚[0], 末 = 锚[锚.length - 1];
    for (let i = 0; i <= 首; i++) 值[i] = 值[首];
    for (let i = 末; i < n; i++) 值[i] = 值[末];
    for (let j = 0; j < 锚.length - 1; j++) {
      const a = 锚[j], b = 锚[j + 1];
      const 跨 = s[b] - s[a];
      const ha = 值[a], hb = 值[b];
      for (let i = a + 1; i < b; i++) {
        const t = 跨 > 1e-9 ? (s[i] - s[a]) / 跨 : (i - a) / (b - a);
        值[i] = ha + (hb - ha) * t;
      }
    }
    return { 值, 显式, 有锚: true, 锚 };
  }

  // 闭合曲线（多边形边界）：与线相同的球面非均匀 Catmull-Rom，但首尾循环相接。
  function 地形环曲线段(点们, i, 采样数) {
    const n = 点们.length;
    const j = (i + 1) % n, prev = (i - 1 + n) % n, next = (i + 2) % n;
    const nf = Math.max(2, Math.round(采样数) || 2);
    const v1 = K.向量(点们[i][0], 点们[i][1]);
    const v2 = K.向量(点们[j][0], 点们[j][1]);
    const v0 = K.向量(点们[prev][0], 点们[prev][1]);
    const v3 = K.向量(点们[next][0], 点们[next][1]);
    const d12 = 地形向量弦长(v1, v2);
    const d01 = 地形向量弦长(v0, v1), d23 = 地形向量弦长(v2, v3);
    const k1 = d12 / Math.max(1e-12, d01 + d12);
    const k2 = d12 / Math.max(1e-12, d12 + d23);
    const m1 = [(v2[0] - v0[0]) * k1, (v2[1] - v0[1]) * k1, (v2[2] - v0[2]) * k1];
    const m2 = [(v3[0] - v1[0]) * k2, (v3[1] - v1[1]) * k2, (v3[2] - v1[2]) * k2];
    const 出 = [];
    for (let s = 0; s <= nf; s++) {
      const u = s / nf, u2 = u * u, u3 = u2 * u;
      const h00 = 2 * u3 - 3 * u2 + 1, h10 = u3 - 2 * u2 + u;
      const h01 = -2 * u3 + 3 * u2, h11 = u3 - u2;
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

  function 地形环弧长们(点们) {
    const n = 点们.length;
    const s = [0];
    let 总 = 0;
    for (let i = 0; i < n; i++) {
      const 样 = 地形环曲线段(点们, i, 12);
      let d = 0;
      for (let k = 1; k < 样.length; k++) d += K.角距(样[k - 1], 样[k]);
      总 += d;
      if (i < n - 1) s.push(总);
    }
    return { s, L: 总 };
  }

  // 面的高程求值（闭合边界）：
  // 无手动点 → 0/中灰；一个手动点 → 整圈同高；多个手动点 → 沿闭合边界弧长在相邻手动点之间
  // 线性插值（含首尾环绕的两段），未手动点保持 显式=false。
  function 地形面有效高程们(项) {
    const 点们 = 项 && Array.isArray(项.点) ? 项.点 : [];
    const 高们 = 项 && Array.isArray(项.高) ? 项.高 : [];
    const n = 点们.length;
    const 显式 = new Array(n).fill(false);
    const 值 = new Array(n).fill(0);
    const 锚 = [];
    for (let i = 0; i < n; i++) {
      const h = 高们[i];
      if (h !== null && h !== undefined && isFinite(Number(h))) {
        显式[i] = true;
        值[i] = 地形高度钳制(Number(h));
        锚.push(i);
      }
    }
    if (!锚.length) return { 值, 显式, 有锚: false, 锚 };
    if (锚.length === 1) {
      值.fill(值[锚[0]]);
      return { 值, 显式, 有锚: true, 锚 };
    }
    const { s, L } = 地形环弧长们(点们);
    for (let i = 0; i < n; i++) {
      if (显式[i]) continue;
      let 前 = -1, 后 = -1;
      for (let d = 1; d <= n; d++) {
        const j = (i - d + n) % n;
        if (显式[j]) { 前 = j; break; }
      }
      for (let d = 1; d <= n; d++) {
        const j = (i + d) % n;
        if (显式[j]) { 后 = j; break; }
      }
      if (前 < 0 || 后 < 0) continue;
      const 跨前到后 = (s[后] - s[前] + L) % L;
      const 跨前到点 = (s[i] - s[前] + L) % L;
      const t = 跨前到后 > 1e-9 ? Math.max(0, Math.min(1, 跨前到点 / 跨前到后)) : 0;
      值[i] = 值[前] + (值[后] - 值[前]) * t;
    }
    return { 值, 显式, 有锚: true, 锚 };
  }

  // 经纬折线 → 可见屏幕段：球面断在背面，平面断在地图接缝。
  function 地形屏幕片(经纬们) {
    if (!经纬们 || !经纬们.length) return [];
    const 片们 = [];
    let 当 = [];
    for (const p of 经纬们) {
      const s = 地形经纬到屏(p);
      if (s) 当.push(s);
      else { if (当.length > 1) 片们.push(当); 当 = []; }
    }
    if (当.length > 1) 片们.push(当);
    const 出 = [];
    for (const 片 of 片们) for (const 段 of 拆接缝(片)) if (段.length > 1) 出.push(段);
    return 出;
  }

  function 地形折线路径(点们, 闭合 = false) {
    return 地形屏幕片(地形加密折线(点们, 闭合));
  }

  function 地形画折线段(目标, 片们) {
    if (!片们 || !片们.length) return;
    目标.beginPath();
    for (const 片 of 片们) {
      目标.moveTo(片[0][0], 片[0][1]);
      for (let i = 1; i < 片.length; i++) 目标.lineTo(片[i][0], 片[i][1]);
    }
    目标.stroke();
  }

  // 完整可见的多边形才直接填色；跨地平线/接缝时只描边，避免把背面连成一片。
  function 地形填多边形(目标, 点们) {
    const 经纬们 = 地形加密折线(点们, true);
    if (经纬们.length < 4) return;
    const 屏 = [];
    for (const p of 经纬们) {
      const s = 地形经纬到屏(p);
      if (!s) return;
      屏.push(s);
    }
    if (!投影项.球) {
      const 半周像素 = Math.PI * 基准() * 视图.倍率;
      for (let i = 1; i < 屏.length; i++) {
        if (Math.abs(屏[i][0] - 屏[i - 1][0]) > 半周像素) return;
      }
      if (Math.abs(屏[0][0] - 屏[屏.length - 1][0]) > 半周像素) return;
    }
    目标.beginPath();
    目标.moveTo(屏[0][0], 屏[0][1]);
    for (let i = 1; i < 屏.length; i++) 目标.lineTo(屏[i][0], 屏[i][1]);
    目标.closePath();
    目标.fill();
  }

  /* ── 固定 res 4 参考网格 ─────────────────────────────── */

  function 地形边界段(边) {
    const 原始 = [];
    for (const [纬, 经] of 边) {
      let p = null;
      if (地形经纬可见(经, 纬)) {
        try {
          const q = 经纬到屏幕([经, 纬]);
          if (q && isFinite(q[0]) && isFinite(q[1])) p = q;
        } catch (错) { p = null; }
      }
      原始.push(p);
    }
    const 片们 = [];
    let 当 = [];
    let 无缺 = true;
    for (const p of 原始) {
      if (p) 当.push(p);
      else {
        无缺 = false;
        if (当.length > 1) 片们.push(当);
        当 = [];
      }
    }
    if (当.length > 1) 片们.push(当);
    if (无缺 && 片们.length === 1) 片们[0] = 片们[0].concat([片们[0][0]]);
    return 片们;
  }

  function 地形根屏框(根) {
    let 边;
    try { 边 = window.h3.cellToBoundary(根); } catch (错) { return null; }
    const 段们 = 地形边界段(边);
    if (!段们.length) return null;
    let x0 = Infinity, y0 = Infinity, x1 = -Infinity, y1 = -Infinity;
    for (const 段 of 段们) {
      for (const p of 段) {
        if (p[0] < x0) x0 = p[0];
        if (p[1] < y0) y0 = p[1];
        if (p[0] > x1) x1 = p[0];
        if (p[1] > y1) y1 = p[1];
      }
    }
    return [x0, y0, x1, y1];
  }

  let 地形根组缓存 = null;
  function 地形res4根组() {
    if (地形根组缓存) return 地形根组缓存;
    const 组们 = [];
    for (const 根 of window.h3.getRes0Cells()) {
      let 格们 = [];
      try { 格们 = window.h3.cellToChildren(根, 地形固定层); } catch (错) { 格们 = []; }
      组们.push({ 根, 格们 });
    }
    地形根组缓存 = 组们;
    return 组们;
  }

  function 地形边像素() {
    const 比例 = (投影项.球 ? 球基准() : 基准()) * 视图.倍率;
    return 比例 * 地形边长 / 地形地球半径;
  }

  function 地形应显示网格() {
    return 地形边像素() >= 地形网格显示边像素;
  }

  function 地形网格键() {
    const [宽, 高] = 尺寸();
    return [
      宽, 高, dpr, 投影项.名,
      投影项.球 ? 球四元数.join(',') : '',
      视图.经度, 视图.纬度, 视图.倍率, 视图.转角 || 0,
    ].join('|');
  }

  function 地形重建网格() {
    const 键 = 地形网格键();
    if (!地形模式 || !地形可用() || !地形显示全部网格 || !地形应显示网格()) {
      地形网格缓存 = { 键, 位图: null, 格数: 0 };
      return;
    }
    const 起时 = performance.now();
    const [宽, 高] = 尺寸();
    const 路径 = new Path2D();
    let 格数 = 0;
    const 边距 = 32;
    for (const { 根, 格们 } of 地形res4根组()) {
      const 框 = 地形根屏框(根);
      if (!框 || 框[2] < -边距 || 框[0] > 宽 + 边距 || 框[3] < -边距 || 框[1] > 高 + 边距) continue;
      for (const 格 of 格们) {
        let 边;
        try { 边 = window.h3.cellToBoundary(格); } catch (错) { continue; }
        const 段们 = 地形边界段(边);
        if (!段们.length) continue;
        let x0 = Infinity, y0 = Infinity, x1 = -Infinity, y1 = -Infinity;
        for (const 段 of 段们) {
          for (const p of 段) {
            if (p[0] < x0) x0 = p[0];
            if (p[1] < y0) y0 = p[1];
            if (p[0] > x1) x1 = p[0];
            if (p[1] > y1) y1 = p[1];
          }
        }
        if (x1 < -边距 || x0 > 宽 + 边距 || y1 < -边距 || y0 > 高 + 边距) continue;
        for (const 段 of 段们) {
          for (const 片 of 拆接缝(段)) {
            if (片.length < 2) continue;
            路径.moveTo(片[0][0], 片[0][1]);
            for (let i = 1; i < 片.length; i++) 路径.lineTo(片[i][0], 片[i][1]);
          }
        }
        格数++;
      }
    }
    // 把网格栅格化到离屏位图：拖动/画线时每帧只需 drawImage，不用重描上万条六边形边。
    const 位图 = document.createElement('canvas');
    位图.width = 地形画布.width;
    位图.height = 地形画布.height;
    const 位上 = 位图.getContext('2d');
    if (位上) {
      位上.setTransform(dpr, 0, 0, dpr, 0, 0);
      位上.strokeStyle = 地形网格色();
      位上.globalAlpha = 0.34;
      位上.lineWidth = 0.9;
      位上.lineJoin = 'round';
      位上.stroke(路径);
    }
    地形网格缓存 = { 键, 位图, 格数, 耗时: +(performance.now() - 起时).toFixed(1) };
  }

  function 排地形网格重建() {
    const 键 = 地形网格键();
    if (地形网格计时 && 地形网格待键 === 键) return;
    if (地形网格计时) clearTimeout(地形网格计时);
    地形网格待键 = 键;
    地形网格计时 = setTimeout(() => {
      地形网格计时 = 0;
      地形网格待键 = '';
      if (!地形模式 || !地形可用() || !地形显示全部网格 || !地形应显示网格()) return;
      if (地形网格缓存.键 === 地形网格键() && 地形网格缓存.位图) return;
      地形重建网格();
      if (地形模式) 画地形();
    }, 90);
  }

  function 地形画网格层(目标) {
    if (!地形显示全部网格 || !地形应显示网格()) return;
    const 键 = 地形网格键();
    if (地形网格缓存.键 !== 键 || !地形网格缓存.位图) { 排地形网格重建(); return; }
    const [宽, 高] = 尺寸();
    目标.drawImage(地形网格缓存.位图, 0, 0, 宽, 高);
  }

  function 地形切换网格() {
    if (!地形模式) return;
    地形显示全部网格 = !地形显示全部网格;
    if (!地形显示全部网格) {
      if (地形网格计时) { clearTimeout(地形网格计时); 地形网格计时 = 0; 地形网格待键 = ''; }
      地形报('全部网格：关');
      排画地形();
      return;
    }
    if (!地形应显示网格()) {
      地形报('全部网格：开（放大后显示）');
      排画地形();
      return;
    }
    if (地形网格缓存.键 !== 地形网格键() || !地形网格缓存.位图) 排地形网格重建();
    地形报('全部网格：开');
    排画地形();
  }

  function 地形画悬停格(目标) {
    if (!地形悬停格) return;
    let 边;
    try { 边 = window.h3.cellToBoundary(地形悬停格); } catch (错) { return; }
    const 段们 = 地形边界段(边);
    if (!段们.length) return;
    目标.save();
    目标.strokeStyle = 地形网格色();
    目标.lineWidth = 2.4;
    目标.lineJoin = 'round';
    目标.lineCap = 'round';
    目标.globalAlpha = 0.9;
    目标.beginPath();
    for (const 段 of 段们) {
      for (const 片 of 拆接缝(段)) {
        if (片.length < 2) continue;
        目标.moveTo(片[0][0], 片[0][1]);
        for (let i = 1; i < 片.length; i++) 目标.lineTo(片[i][0], 片[i][1]);
      }
    }
    目标.stroke();
    目标.restore();
  }

  /* ── 约束几何与草稿 ──────────────────────────────────── */

  function 地形画顶点(目标, 点们, 草稿 = false, 面 = false, 强调 = false) {
    for (let i = 0; i < 点们.length; i++) {
      const s = 地形经纬到屏(点们[i]);
      if (!s) continue;
      const 首 = 面 && i === 0 && 草稿 && 点们.length >= 3;
      目标.save();
      目标.beginPath();
      目标.arc(s[0], s[1], 草稿 ? (首 ? 5 : 4) : (强调 ? 3.8 : 2.6), 0, Math.PI * 2);
      目标.fillStyle = 首 ? 地形约束色 : (!面 && 草稿 ? 地形点默认色 : '#fffaf0');
      目标.fill();
      目标.lineWidth = (草稿 || 强调) ? 2 : 1.4;
      目标.strokeStyle = 地形约束色;
      目标.stroke();
      if (首) {
        目标.beginPath();
        目标.arc(s[0], s[1], 8, 0, Math.PI * 2);
        目标.lineWidth = 1.2;
        目标.globalAlpha = 0.7;
        目标.stroke();
      }
      目标.restore();
    }
  }

  function 地形线屏幕采样数(点们, i) {
    const a = 地形经纬到屏(点们[i]), b = 地形经纬到屏(点们[i + 1]);
    if (a && b) {
      const d = Math.hypot(a[0] - b[0], a[1] - b[1]);
      if (d > 120) return Math.min(64, Math.max(12, Math.ceil(d / 12) * 2));
    }
    return 12;
  }

  // 线：每两个控制点之间的曲线分成两半，各属于一端控制点的 1/2 段，
  // 颜色取该点有效高程的色带；未设任何手动点的线整体中灰。
  // 点中心：只有手动设置的点显示高程色；默认/插值点保持中灰。
  function 地形画线约束(目标, 项) {
    const 点们 = 项 && 项.点;
    if (!点们 || 点们.length < 2) return;
    const 有效 = 地形线有效高程们(项);
    const 擦模式 = 地形工具 === '擦';
    const 画半 = (经纬们, 色) => {
      const 片们 = 地形屏幕片(经纬们);
      if (!片们.length) return;
      目标.save();
      目标.strokeStyle = 色;
      目标.lineWidth = 2.4;
      目标.lineJoin = 'round';
      目标.lineCap = 'round';
      目标.globalAlpha = 0.96;
      地形画折线段(目标, 片们);
      目标.restore();
    };
    for (let i = 0; i < 点们.length - 1; i++) {
      const 采样数 = 地形线屏幕采样数(点们, i);
      const 样 = 地形线曲线段(点们, i, 采样数);
      const 半 = 采样数 / 2;
      if (!有效.有锚) {
        画半(样, 地形线默认色);
      } else {
        画半(样.slice(0, 半 + 1), 地形高度颜色(有效.值[i]));
        画半(样.slice(半), 地形高度颜色(有效.值[i + 1]));
      }
    }
    for (let i = 0; i < 点们.length; i++) {
      const s = 地形经纬到屏(点们[i]);
      if (!s) continue;
      const 显式 = 有效.显式[i];
      const 色 = 显式 ? 地形高度颜色(有效.值[i]) : 地形点默认色;
      const 半径 = 擦模式 ? 3.8 : (显式 ? 3.0 : 2.6);
      目标.save();
      目标.beginPath();
      目标.arc(s[0], s[1], 半径, 0, Math.PI * 2);
      目标.fillStyle = 色;
      目标.fill();
      目标.lineWidth = (擦模式 || 显式) ? 1.8 : 1.3;
      目标.strokeStyle = '#4f4b45';
      目标.stroke();
      目标.restore();
    }
  }

  function 地形面段采样数(点们, i) {
    const 下 = (i + 1) % 点们.length;
    const a = 地形经纬到屏(点们[i]), b = 地形经纬到屏(点们[下]);
    if (a && b) {
      const d = Math.hypot(a[0] - b[0], a[1] - b[1]);
      if (d > 120) return Math.min(64, Math.max(12, Math.ceil(d / 12) * 2));
    }
    return 12;
  }

  // 完整可见且不跨接缝的平滑闭合屏幕环（用于面内部填色/裁剪）；否则 null。
  function 地形面屏幕环(点们) {
    const n = 点们.length;
    const 球 = 投影项.球;
    const 半周 = 球 ? 0 : Math.PI * 基准() * 视图.倍率;
    const 环 = [];
    let 上 = null;
    for (let i = 0; i < n; i++) {
      const N = 地形面段采样数(点们, i);
      const 样 = 地形环曲线段(点们, i, N);
      for (let k = (i === 0 ? 0 : 1); k <= N; k++) {
        if (i === n - 1 && k === N) continue;
        const s = 地形经纬到屏(样[k]);
        if (!s) return null;
        if (上 && !球 && Math.abs(s[0] - 上[0]) > 半周) return null;
        环.push(s);
        上 = s;
      }
    }
    return 环.length >= 3 ? 环 : null;
  }

  // 面内部高程插值：以闭合边界的有效高度为 Dirichlet 条件，在屏幕采样网格上解离散 Laplace 方程
  // （SOR 迭代）。调和插值平滑、无过冲且适应凹多边形；离屏后按网格色带绘制并裁剪到平滑曲线内。
  function 地形填面高度(目标, 项, 有效) {
    const 点们 = 项 && 项.点;
    if (!点们 || 点们.length < 3) return false;
    const n = 点们.length;
    const 球 = 投影项.球;
    const 半周 = 球 ? 0 : Math.PI * 基准() * 视图.倍率;
    const 环屏 = [], 环高 = [];
    let 上 = null;
    for (let i = 0; i < n; i++) {
      const 下 = (i + 1) % n;
      const N = 地形面段采样数(点们, i);
      const 样 = 地形环曲线段(点们, i, N);
      const cum = [0];
      let 总 = 0;
      for (let k = 1; k <= N; k++) { 总 += K.角距(样[k - 1], 样[k]); cum.push(总); }
      const h0 = 有效.值[i], h1 = 有效.值[下];
      for (let k = (i === 0 ? 0 : 1); k <= N; k++) {
        if (i === n - 1 && k === N) continue;
        const s = 地形经纬到屏(样[k]);
        if (!s) return false;
        if (上 && !球 && Math.abs(s[0] - 上[0]) > 半周) return false;
        const f = 总 > 1e-9 ? cum[k] / 总 : k / N;
        环屏.push(s);
        环高.push(h0 + (h1 - h0) * f);
        上 = s;
      }
    }
    if (环屏.length < 3) return false;
    let minx = Infinity, maxx = -Infinity, miny = Infinity, maxy = -Infinity;
    for (const p of 环屏) {
      if (p[0] < minx) minx = p[0];
      if (p[0] > maxx) maxx = p[0];
      if (p[1] < miny) miny = p[1];
      if (p[1] > maxy) maxy = p[1];
    }
    const 宽盒 = maxx - minx, 高盒 = maxy - miny;
    if (!(宽盒 > 1 && 高盒 > 1)) return false;
    const 步 = Math.max(4, Math.max(宽盒, 高盒) / 96);
    const nx = Math.max(1, Math.ceil(宽盒 / 步)), ny = Math.max(1, Math.ceil(高盒 / 步));
    const 总格 = nx * ny;
    const 内 = new Uint8Array(总格);
    let 内数 = 0;
    for (let j = 0; j < ny; j++) {
      const cy = miny + (j + 0.5) * 步;
      for (let i = 0; i < nx; i++) {
        const cx = minx + (i + 0.5) * 步;
        if (在多边形内(cx, cy, 环屏)) { 内[j * nx + i] = 1; 内数++; }
      }
    }
    if (!内数) return false;
    const 边 = new Uint8Array(总格);
    const 高格 = new Float32Array(总格);
    let 边和 = 0, 边数 = 0;
    for (let j = 0; j < ny; j++) {
      for (let i = 0; i < nx; i++) {
        const idx = j * nx + i;
        if (!内[idx]) continue;
        let 是边 = i === 0 || j === 0 || i === nx - 1 || j === ny - 1;
        if (!是边) 是边 = !内[idx - 1] || !内[idx + 1] || !内[idx - nx] || !内[idx + nx];
        if (!是边) continue;
        const cx = minx + (i + 0.5) * 步, cy = miny + (j + 0.5) * 步;
        let 最 = Infinity, 归 = 0;
        for (let k = 0; k < 环屏.length; k++) {
          const dx = 环屏[k][0] - cx, dy = 环屏[k][1] - cy;
          const d2 = dx * dx + dy * dy;
          if (d2 < 最) { 最 = d2; 归 = 环高[k]; }
        }
        高格[idx] = 归;
        边[idx] = 1;
        边和 += 归;
        边数++;
      }
    }
    const 平均边 = 边数 ? 边和 / 边数 : 0;
    const 未知 = [];
    for (let idx = 0; idx < 总格; idx++) {
      if (内[idx] && !边[idx]) { 高格[idx] = 平均边; 未知.push(idx); }
    }
    const ω = 1.8;
    for (let it = 0; it < 140 && 未知.length; it++) {
      let 最大差 = 0;
      for (let k = 0; k < 未知.length; k++) {
        const idx = 未知[k];
        const 旧 = 高格[idx];
        const 均 = (高格[idx - 1] + 高格[idx + 1] + 高格[idx - nx] + 高格[idx + nx]) * 0.25;
        const 新 = 旧 + ω * (均 - 旧);
        const 差 = Math.abs(新 - 旧);
        if (差 > 最大差) 最大差 = 差;
        高格[idx] = 新;
      }
      if (最大差 < 0.5) break;
    }
    const 图 = document.createElement('canvas');
    图.width = nx;
    图.height = ny;
    const 图上 = 图.getContext('2d');
    if (!图上) return false;
    const img = 图上.createImageData(nx, ny);
    for (let j = 0; j < ny; j++) {
      for (let i = 0; i < nx; i++) {
        const idx = j * nx + i;
        let 涂 = false, 值 = 0;
        if (内[idx]) { 涂 = true; 值 = 高格[idx]; }
        else {
          let 和 = 0, 数 = 0;
          for (let dj = -1; dj <= 1; dj++) {
            for (let di = -1; di <= 1; di++) {
              if (!di && !dj) continue;
              const ni = i + di, nj = j + dj;
              if (ni < 0 || nj < 0 || ni >= nx || nj >= ny) continue;
              const nidx = nj * nx + ni;
              if (内[nidx]) { 和 += 高格[nidx]; 数++; }
            }
          }
          if (数) { 涂 = true; 值 = 和 / 数; }
        }
        if (!涂) continue;
        const c = 地形高度色带RGB[地形高度带索引(值)];
        const o = idx * 4;
        img.data[o] = c[0]; img.data[o + 1] = c[1]; img.data[o + 2] = c[2]; img.data[o + 3] = 255;
      }
    }
    图上.putImageData(img, 0, 0);
    目标.save();
    目标.beginPath();
    目标.moveTo(环屏[0][0], 环屏[0][1]);
    for (let k = 1; k < 环屏.length; k++) 目标.lineTo(环屏[k][0], 环屏[k][1]);
    目标.closePath();
    目标.clip();
    目标.imageSmoothingEnabled = true;
    目标.drawImage(图, 0, 0, nx, ny, minx, miny, nx * 步, ny * 步);
    目标.restore();
    return true;
  }

  function 地形画面约束(目标, 项) {
    const 点们 = 项 && 项.点;
    if (!点们 || 点们.length < 3) return;
    const 有效 = 地形面有效高程们(项);
    const 擦模式 = 地形工具 === '擦';
    if (有效.有锚) {
      地形填面高度(目标, 项, 有效);
    } else {
      const 环 = 地形面屏幕环(点们);
      if (环) {
        目标.save();
        目标.beginPath();
        目标.moveTo(环[0][0], 环[0][1]);
        for (let k = 1; k < 环.length; k++) 目标.lineTo(环[k][0], 环[k][1]);
        目标.closePath();
        目标.fillStyle = 'rgba(138, 135, 130, 0.12)';
        目标.fill();
        目标.restore();
      }
    }
    const 画半 = (经纬们, 色) => {
      const 片们 = 地形屏幕片(经纬们);
      if (!片们.length) return;
      目标.save();
      目标.strokeStyle = 色;
      目标.lineWidth = 2.4;
      目标.lineJoin = 'round';
      目标.lineCap = 'round';
      目标.globalAlpha = 0.96;
      地形画折线段(目标, 片们);
      目标.restore();
    };
    const n = 点们.length;
    for (let i = 0; i < n; i++) {
      const 下 = (i + 1) % n;
      const N = 地形面段采样数(点们, i);
      const 样 = 地形环曲线段(点们, i, N);
      const 半 = N / 2;
      if (!有效.有锚) {
        画半(样, 地形线默认色);
      } else {
        画半(样.slice(0, 半 + 1), 地形高度颜色(有效.值[i]));
        画半(样.slice(半), 地形高度颜色(有效.值[下]));
      }
    }
    for (let i = 0; i < n; i++) {
      const s = 地形经纬到屏(点们[i]);
      if (!s) continue;
      const 显式 = 有效.显式[i];
      const 色 = 显式 ? 地形高度颜色(有效.值[i]) : 地形点默认色;
      const 半径 = 擦模式 ? 3.8 : (显式 ? 3.0 : 2.6);
      目标.save();
      目标.beginPath();
      目标.arc(s[0], s[1], 半径, 0, Math.PI * 2);
      目标.fillStyle = 色;
      目标.fill();
      目标.lineWidth = (擦模式 || 显式) ? 1.8 : 1.3;
      目标.strokeStyle = '#4f4b45';
      目标.stroke();
      目标.restore();
    }
  }

  function 地形画悬停点(目标) {
    if (!地形模式 || 地形工具 !== '无' || !地形悬停点) return;
    const 列 = 地形约束[地形悬停点.型];
    const 项 = 列 && 列[地形悬停点.形];
    const p = 项 && 项.点 && 项.点[地形悬停点.点];
    if (!p) return;
    const s = 地形经纬到屏(p);
    if (!s) return;
    const 高亮 = !!(地形点拖拽 || 地形高度拖拽);
    目标.save();
    目标.beginPath();
    目标.arc(s[0], s[1], 8, 0, Math.PI * 2);
    目标.lineWidth = 3.6;
    目标.strokeStyle = 'rgba(255, 250, 240, 0.95)';
    目标.stroke();
    目标.beginPath();
    目标.arc(s[0], s[1], 8, 0, Math.PI * 2);
    目标.lineWidth = 1.6;
    目标.strokeStyle = 高亮 ? '#3a342a' : 地形网格色();
    目标.stroke();
    目标.restore();
  }

  function 地形画已存约束(目标) {
    // 先画所有面（含不透明高度填充），再画线，保证线约束在面之上可见。
    for (const 项 of 地形约束.面) 地形画面约束(目标, 项);
    for (const 项 of 地形约束.线) 地形画线约束(目标, 项);
  }

  function 地形画草稿(目标) {
    const 草稿 = 地形草稿;
    if (!草稿 || !草稿.点.length) return;
    const 是面 = 草稿.型 === '面';
    const 预览 = 草稿.点.map((p) => [p[0], p[1]]);
    if (地形指针 && 地形工具 === 草稿.型) {
      const 末 = 预览[预览.length - 1];
      const 屏末 = 地形经纬到屏(末), 屏指 = 地形经纬到屏(地形指针);
      const 距 = (屏末 && 屏指) ? Math.hypot(屏末[0] - 屏指[0], 屏末[1] - 屏指[1]) : 0;
      if (距 > 2) {
        预览.push([地形指针[0], 地形指针[1]]);
        if (是面 && 预览.length >= 3) 预览.push([预览[0][0], 预览[0][1]]);
      }
    }
    if (预览.length >= 2) {
      const 片们 = 地形折线路径(预览, false);
      if (片们.length) {
        目标.save();
        目标.strokeStyle = 地形约束色;
        目标.lineWidth = 2;
        目标.lineJoin = 'round';
        目标.lineCap = 'round';
        目标.globalAlpha = 0.85;
        目标.setLineDash([6, 5]);
        地形画折线段(目标, 片们);
        目标.restore();
      }
    }
    地形画顶点(目标, 草稿.点, true, 是面);
  }

  function 地形画擦除圈(目标) {
    if (地形工具 !== '擦' || !地形指针屏) return;
    const [x, y] = 地形指针屏;
    目标.save();
    目标.beginPath();
    目标.arc(x, y, 地形擦半径, 0, Math.PI * 2);
    目标.fillStyle = 'rgba(255, 250, 240, 0.28)';
    目标.fill();
    目标.strokeStyle = 地形约束色;
    目标.lineWidth = 1.6;
    目标.globalAlpha = 0.9;
    目标.stroke();
    目标.restore();
  }

  function 地形点同(a, b) {
    if (!a || !b) return !a && !b;
    return a.型 === b.型 && a.形 === b.形 && a.点 === b.点;
  }

  function 地形找控制点(px, py) {
    let 最 = 地形吸附半径 + 1e-6, 中 = null;
    for (const 型 of ['线', '面']) {
      const 列 = 地形约束[型];
      for (let 形 = 0; 形 < 列.length; 形++) {
        const 项 = 列[形];
        const 点们 = 项 && 项.点;
        if (!点们) continue;
        for (let pi = 0; pi < 点们.length; pi++) {
          const s = 地形经纬到屏(点们[pi]);
          if (!s) continue;
          const d = Math.hypot(s[0] - px, s[1] - py);
          if (d <= 地形吸附半径 && d < 最) { 最 = d; 中 = { 型, 形, 点: pi }; }
        }
      }
    }
    return 中;
  }

  function 地形画悬停(px, py) {
    if (!地形模式 || !地形可用()) return;
    const 经纬 = 地形屏幕到经纬(px, py);
    let 新格 = null;
    try { 新格 = 经纬 ? window.h3.latLngToCell(经纬[1], 经纬[0], 地形固定层) : null; } catch (错) { 新格 = null; }
    const 新屏 = 经纬 ? [px, py] : null;
    const 屏变 = (新屏 == null) !== (地形指针屏 == null)
      || (新屏 && (新屏[0] !== 地形指针屏[0] || 新屏[1] !== 地形指针屏[1]));
    let 新悬点 = null;
    if (地形工具 === '无' && 经纬) {
      if (地形点拖拽) 新悬点 = { 型: 地形点拖拽.型, 形: 地形点拖拽.形, 点: 地形点拖拽.点 };
      else if (地形高度拖拽) 新悬点 = { 型: 地形高度拖拽.型, 形: 地形高度拖拽.形, 点: 地形高度拖拽.点 };
      else 新悬点 = 地形找控制点(px, py);
    }
    const 悬变 = !地形点同(新悬点, 地形悬停点);
    if (新格 !== 地形悬停格 || JSON.stringify(经纬) !== JSON.stringify(地形指针) || 屏变 || 悬变) {
      地形悬停格 = 新格;
      地形指针 = 经纬;
      地形指针屏 = 新屏;
      地形悬停点 = 新悬点;
      排画地形();
      if (悬变 || 屏变) 更新光标();
    }
  }

  let 地形画待 = 0;
  function 排画地形() {
    if (地形画待) return;
    地形画待 = requestAnimationFrame(() => {
      地形画待 = 0;
      if (地形模式) 画地形();
    });
  }

  let 地形临时提示 = '';
  let 地形提示计时 = 0;
  function 地形报(文) {
    地形临时提示 = 文 || '';
    if (地形提示计时) { clearTimeout(地形提示计时); 地形提示计时 = 0; }
    if (文) {
      地形提示计时 = setTimeout(() => {
        地形提示计时 = 0;
        地形临时提示 = '';
        if (地形模式) 地形更新顶栏();
      }, 2400);
    }
    if (地形模式) 地形更新顶栏();
  }

  function 地形更新顶栏() {
    if (!地形提示) return;
    if (!地形模式) {
      地形提示.hidden = true;
      地形提示.textContent = '';
      地形提示.title = '';
      return;
    }
    地形提示.hidden = false;
    // 顶栏只给最基础的当前状态，不暴露 res、分级、计数等实现参数。
    let 文 = '地形模式 按“t”切换';
    if (地形工具 === '线') 文 = '画线 · 左键加点 · 右键结束 · Q 返回';
    else if (地形工具 === '面') 文 = '画面 · 左键加点 · 点起点/右键闭合 · Q 返回';
    else if (地形工具 === '擦') 文 = '擦点 · 左键或拖动擦除 · Q 返回';
    if (地形临时提示) 文 += ' · ' + 地形临时提示;
    地形提示.textContent = 文;
    地形提示.title = 文;
  }

  function 画地形() {
    if (!地形模式 || !地形上) return;
    const [宽, 高] = 尺寸();
    地形上.save();
    地形上.setTransform(dpr, 0, 0, dpr, 0, 0);
    地形上.clearRect(0, 0, 宽, 高);
    地形画网格层(地形上);
    地形画已存约束(地形上);
    const 预览用GL = !!(window.地形预览 && 地形预览.可用());
    if (阶段3预览开) {
      // 实际高程在高一层 WebGL 画布上铺贴图；交互/草稿在再上一层
    } else if (阶段2预览开) {
      if (!预览用GL) 地形画阶段2预览层(地形上);
    } else {
      地形画预览层(地形上);   // 阶段 1 调试预览
    }
    地形上.restore();
    if (地形交互上) {
      地形交互上.save();
      地形交互上.setTransform(dpr, 0, 0, dpr, 0, 0);
      地形交互上.clearRect(0, 0, 宽, 高);
      地形画悬停格(地形交互上);
      地形画悬停点(地形交互上);
      地形画草稿(地形交互上);
      地形画擦除圈(地形交互上);
      地形交互上.restore();
    }
    阶段预览绘制GL();
    地形更新顶栏();
  }

  function 更新地形悬停(px, py) {
    地形画悬停(px, py);
  }

  /* ── 地形工具与约束数据 ──────────────────────────────── */

  function 地形设工具(名) {
    if (!地形模式) return;
    if (名 !== '线' && 名 !== '面' && 名 !== '擦') 名 = '无';
    if (地形工具 === 名) return;
    地形结束所有交互();
    地形工具 = 名;
    地形草稿 = null;
    地形临时提示 = '';
    if (地形提示计时) { clearTimeout(地形提示计时); 地形提示计时 = 0; }
    更新光标();
    地形更新顶栏();
    排画地形();
  }

  function 地形取消工具() {
    if (!地形模式) return;
    地形结束所有交互();
    const 旧 = 地形工具;
    地形工具 = '无';
    地形草稿 = null;
    地形临时提示 = '';
    if (地形提示计时) { clearTimeout(地形提示计时); 地形提示计时 = 0; }
    更新光标();
    地形更新顶栏();
    排画地形();
    if (旧 === '无') return;
  }

  function 地形添点(px, py) {
    if (!地形模式 || (地形工具 !== '线' && 地形工具 !== '面')) return;
    const 经纬 = 地形屏幕到经纬(px, py);
    if (!经纬) return;
    if (地形工具 === '面' && 地形草稿 && 地形草稿.点.length >= 3) {
      const 起屏 = 地形经纬到屏(地形草稿.点[0]);
      if (起屏 && Math.hypot(起屏[0] - px, 起屏[1] - py) <= 9) { 地形完成草稿(); return; }
    }
    if (!地形草稿 || 地形草稿.型 !== 地形工具) 地形草稿 = { 型: 地形工具, 点: [] };
    const 上点 = 地形草稿.点[地形草稿.点.length - 1];
    if (上点) {
      const 上屏 = 地形经纬到屏(上点);
      if (上屏 && Math.hypot(上屏[0] - px, 上屏[1] - py) < 3) return;
    }
    地形草稿.点.push(经纬);
    地形临时提示 = '';
    地形更新顶栏();
    排画地形();
  }

  function 地形完成草稿(取消 = false) {
    const 草稿 = 地形草稿;
    if (!草稿) return false;
    const 最少 = 草稿.型 === '面' ? 3 : 2;
    if (取消 || 草稿.点.length < 最少) {
      地形草稿 = null;
      if (!取消) 地形报(草稿.型 === '面' ? '面至少需要 3 个点，草稿已取消' : '线至少需要 2 个点，草稿已取消');
      else 地形更新顶栏();
      排画地形();
      return false;
    }
    const 点 = 草稿.点.map((p) => [p[0], p[1]]);
    if (草稿.型 === '面') 地形约束.面.push({ 点, 高: 点.map(() => null) });
    else 地形约束.线.push({ 点, 高: 点.map(() => null) });
    地形草稿 = null;
    地形版本++;
    地形临时提示 = '';
    地形提交();
    地形更新顶栏();
    排画地形();
    return true;
  }

  /* ── 橡皮：按屏幕距离逐点擦除折线/多边形顶点 ─────────── */

  function 地形擦除在(px, py) {
    if (!地形模式 || 地形工具 !== '擦') return 0;
    let 总擦 = 0;
    const 新组 = { 线: [], 面: [] };
    for (const 型 of ['线', '面']) {
      const 最少 = 型 === '面' ? 3 : 2;
      const 列 = 地形约束[型];
      for (const 项 of 列) {
        const 点们 = 项 && 项.点;
        if (!点们 || !点们.length) continue;
        const 留 = [], 留高 = [];
        const 高们 = Array.isArray(项.高) ? 项.高 : null;
        let 删 = 0;
        for (let pi = 0; pi < 点们.length; pi++) {
          const p = 点们[pi];
          const s = 地形经纬到屏(p);
          if (s && Math.hypot(s[0] - px, s[1] - py) <= 地形擦半径) { 删++; 总擦++; }
          else {
            留.push(p);
            if (高们) 留高.push(高们[pi] === undefined ? null : 高们[pi]);
          }
        }
        if (!删) { 新组[型].push(项); continue; }
        // 删点后若不足最少点数（线 2、面 3），整个图元失效并移除；否则保留剩余点及手动高程。
        if (留.length >= 最少) 新组[型].push({ 点: 留, 高: 高们 ? 留高 : 留.map(() => null) });
      }
    }
    if (!总擦) return 0;
    地形约束 = 新组;
    地形版本++;
    if (地形擦除) 地形擦除.改过 = true;
    地形更新顶栏();
    排画地形();
    return 总擦;
  }

  function 地形擦除开始(px, py, e) {
    if (!地形模式 || 地形工具 !== '擦') return;
    if (地形擦除) 地形擦除结束();
    地形擦除 = {
      按下: true, 改过: false,
      指针: e && e.pointerId !== undefined ? e.pointerId : undefined,
    };
    if (e && 画布.setPointerCapture && e.pointerId !== undefined) {
      try { 画布.setPointerCapture(e.pointerId); } catch (错) { /* 合成事件 */ }
    }
    地形指针屏 = [px, py];
    地形擦除在(px, py);
    更新光标();
  }

  function 地形擦除拖动(px, py) {
    if (!地形模式 || !地形擦除 || !地形擦除.按下) return;
    地形指针屏 = [px, py];
    地形擦除在(px, py);
    更新地形悬停(px, py);
  }

  function 地形擦除结束() {
    const 擦 = 地形擦除;
    if (!擦) return;
    地形擦除 = null;
    if (擦.指针 !== undefined) {
      try { 画布.releasePointerCapture(擦.指针); } catch (错) { /* 已自动释放 */ }
    }
    if (擦.改过) 地形提交();
    更新光标();
    地形更新顶栏();
    排画地形();
  }

  /* ── 空闲模式：折线顶点吸附、左键拖点、右键拖高程 ───── */

  function 地形隐藏高度弹窗() {
    if (地形高度) 地形高度.hidden = true;
  }

  function 地形显示高度弹窗(px, py, 高) {
    if (!地形高度) return;
    if (地形高度值) 地形高度值.textContent = 地形高度取十位(高) + 'm';
    if (地形高度色) 地形高度色.style.background = 地形高度颜色(高);
    地形高度.hidden = false;
    const [宽, 高画] = 尺寸();
    const 盒宽 = 地形高度.offsetWidth || 58, 盒高 = 地形高度.offsetHeight || 58;
    let x = px + 16, y = py + 16;
    if (x + 盒宽 > 宽 - 8) x = px - 盒宽 - 16;
    if (y + 盒高 > 高画 - 8) y = py - 盒高 - 16;
    x = Math.max(8, Math.min(宽 - 盒宽 - 8, x));
    y = Math.max(8, Math.min(高画 - 盒高 - 8, y));
    地形高度.style.left = x + 'px';
    地形高度.style.top = y + 'px';
  }

  function 地形开始点拖拽(px, py, e) {
    const 中 = 地形悬停点;
    if (!中) return false;
    if (地形高度拖拽) 地形结束高度拖拽();
    地形点拖拽 = {
      型: 中.型, 形: 中.形, 点: 中.点,
      指针: e && e.pointerId !== undefined ? e.pointerId : undefined,
      改过: false,
    };
    if (e && 画布.setPointerCapture && e.pointerId !== undefined) {
      try { 画布.setPointerCapture(e.pointerId); } catch (错) { /* 合成事件 */ }
    }
    地形指针屏 = [px, py];
    更新光标();
    排画地形();
    return true;
  }

  function 地形点拖到(px, py) {
    const d = 地形点拖拽;
    if (!d) return;
    const 列 = 地形约束[d.型];
    const 项 = 列 && 列[d.形];
    const p = 项 && 项.点 && 项.点[d.点];
    if (!p) { 地形结束点拖拽(); return; }
    const 经纬 = 地形屏幕到经纬(px, py);
    if (!经纬) return;
    地形指针屏 = [px, py];
    if (Math.hypot(经纬[0] - p[0], 经纬[1] - p[1]) < 1e-9) return;
    项.点[d.点] = 经纬;
    d.改过 = true;
    地形版本++;
    排画地形();
  }

  function 地形结束点拖拽(px, py) {
    const d = 地形点拖拽;
    if (!d) return;
    地形点拖拽 = null;
    if (d.指针 !== undefined) {
      try { 画布.releasePointerCapture(d.指针); } catch (错) { /* 已自动释放 */ }
    }
    if (d.改过) 地形提交();
    更新光标();
    if (px != null && py != null) 更新地形悬停(px, py);
    else { 地形悬停点 = null; 排画地形(); }
  }

  function 地形开始高度拖拽(px, py, e) {
    let 中 = 地形悬停点;
    if (!中) { 中 = 地形找控制点(px, py); 地形悬停点 = 中; }
    if (!中) return false;
    if (地形点拖拽) 地形结束点拖拽();
    const 列 = 地形约束[中.型];
    const 项 = 列 && 列[中.形];
    if (!项 || !Array.isArray(项.点) || !项.点[中.点]) return false;
    const 有效 = 中.型 === '面' ? 地形面有效高程们(项) : 地形线有效高程们(项);
    const 起高 = 有效.值[中.点];
    const 原值 = Array.isArray(项.高) ? 项.高[中.点] : null;
    const 原高 = 原值 !== null && 原值 !== undefined && isFinite(Number(原值)) ? 地形高度钳制(Number(原值)) : null;
    地形高度拖拽 = {
      型: 中.型, 形: 中.形, 点: 中.点,
      指针: e && e.pointerId !== undefined ? e.pointerId : undefined,
      起Y: py, 起高, 原高, 原本显式: 原高 !== null,
      当前高: 起高, 显式: 原高 !== null, 改过: false,
    };
    if (e && 画布.setPointerCapture && e.pointerId !== undefined) {
      try { 画布.setPointerCapture(e.pointerId); } catch (错) { /* 合成事件 */ }
    }
    地形指针屏 = [px, py];
    地形显示高度弹窗(px, py, 起高);
    更新光标();
    排画地形();
    return true;
  }

  function 地形高度拖到(px, py) {
    const d = 地形高度拖拽;
    if (!d) return;
    const 列 = 地形约束[d.型];
    const 项 = 列 && 列[d.形];
    if (!项 || !Array.isArray(项.点) || !项.点[d.点]) { 地形结束高度拖拽(); return; }
    地形指针屏 = [px, py];
    // 向上拖 = 升高（起Y - py 为正），向下拖 = 降低；限制 -7000..7000，按 10m 取整。
    const 原始 = d.起高 + (d.起Y - py) * 地形高度拖拽步;
    let 新, 新显式;
    if (Math.abs(原始 - d.起高) < 0.5) {
      新 = d.起高;
      新显式 = d.原本显式;
      if (Array.isArray(项.高)) 项.高[d.点] = d.原高;
    } else {
      新 = 地形高度钳制(地形高度取十位(原始));
      新显式 = true;
      if (!Array.isArray(项.高)) 项.高 = 项.点.map(() => null);
      while (项.高.length < 项.点.length) 项.高.push(null);
      项.高[d.点] = 新;
    }
    const 净变 = (新显式 !== d.原本显式) || (新显式 && 新 !== d.原高);
    const 变 = 新 !== d.当前高 || 新显式 !== d.显式 || 净变 !== d.改过;
    d.当前高 = 新; d.显式 = 新显式; d.改过 = 净变;
    if (变) {
      地形版本++;
      排画地形();
    }
    地形显示高度弹窗(px, py, 新);
  }

  function 地形结束高度拖拽(px, py) {
    const d = 地形高度拖拽;
    if (!d) return;
    地形高度拖拽 = null;
    if (d.指针 !== undefined) {
      try { 画布.releasePointerCapture(d.指针); } catch (错) { /* 已自动释放 */ }
    }
    地形隐藏高度弹窗();
    if (d.改过) 地形提交();
    更新光标();
    if (px != null && py != null) 更新地形悬停(px, py);
    else { 地形悬停点 = null; 排画地形(); }
  }

  function 地形结束所有交互() {
    if (地形点拖拽) 地形结束点拖拽();
    if (地形高度拖拽) 地形结束高度拖拽();
    if (地形擦除) 地形擦除结束();
    地形悬停点 = null;
    地形隐藏高度弹窗();
  }

  /* ── 吸附点快捷操作：Shift+右键取消高度 / Ctrl+左键插入邻段中点 / Ctrl+右键删点 ── */

  function 地形取消点高度(中) {
    if (!中) return false;
    const 列 = 地形约束[中.型];
    const 项 = 列 && 列[中.形];
    if (!项 || !Array.isArray(项.高)) return false;
    const 旧 = 项.高[中.点];
    if (旧 === null || 旧 === undefined || !isFinite(Number(旧))) return false;
    项.高[中.点] = null;
    地形版本++;
    地形提交();
    return true;
  }

  function 地形插入邻段中点(中, px, py) {
    if (!中) return false;
    const 列 = 地形约束[中.型];
    const 项 = 列 && 列[中.形];
    const 点们 = 项 && 项.点;
    if (!点们) return false;
    const n = 点们.length, i = 中.点, 是面 = 中.型 === '面';
    if (i < 0 || i >= n) return false;
    const 高们 = Array.isArray(项.高) ? 项.高 : null;
    const 左 = 是面 ? (i - 1 + n) % n : (i > 0 ? i - 1 : -1);
    const 右 = 是面 ? i : (i < n - 1 ? i : -1);
    const 左中 = 左 >= 0 ? (是面 ? 地形环曲线段(点们, 左, 2)[1] : 地形线曲线段(点们, 左, 2)[1]) : null;
    const 右中 = 右 >= 0 ? (是面 ? 地形环曲线段(点们, 右, 2)[1] : 地形线曲线段(点们, 右, 2)[1]) : null;
    const 新点 = [], 新高 = [];
    for (let k = 0; k < n; k++) {
      if (k === i && 左中) { 新点.push([左中[0], 左中[1]]); 新高.push(null); }
      新点.push([点们[k][0], 点们[k][1]]);
      新高.push(高们 && 高们[k] !== undefined ? 高们[k] : null);
      if (k === i && 右中) { 新点.push([右中[0], 右中[1]]); 新高.push(null); }
    }
    if (!左中 && !右中) return false;
    地形约束[中.型][中.形] = { 点: 新点, 高: 新高 };
    const 新原序 = i + (左中 ? 1 : 0);
    地形版本++;
    地形提交();
    地形悬停点 = { 型: 中.型, 形: 中.形, 点: 新原序 };
    if (px != null && py != null) 更新地形悬停(px, py);
    else 排画地形();
    更新光标();
    return true;
  }

  function 地形删除点(中, px, py) {
    if (!中) return false;
    const 列 = 地形约束[中.型];
    const 项 = 列 && 列[中.形];
    const 点们 = 项 && 项.点;
    if (!点们) return false;
    const n = 点们.length, i = 中.点, 最少 = 中.型 === '面' ? 3 : 2;
    if (i < 0 || i >= n) return false;
    const 高们 = Array.isArray(项.高) ? 项.高 : null;
    const 新点 = [], 新高 = [];
    for (let k = 0; k < n; k++) {
      if (k === i) continue;
      新点.push([点们[k][0], 点们[k][1]]);
      新高.push(高们 && 高们[k] !== undefined ? 高们[k] : null);
    }
    地形悬停点 = null;
    地形隐藏高度弹窗();
    地形版本++;
    if (新点.length < 最少) 列.splice(中.形, 1);
    else 地形约束[中.型][中.形] = { 点: 新点, 高: 新高 };
    地形提交();
    if (px != null && py != null) 更新地形悬停(px, py);
    else 排画地形();
    更新光标();
    return true;
  }

  /* ── 地形模式专用撤回栈（Ctrl+Z / Ctrl+Shift+Z / Ctrl+Y） ── */

  function 地形约束存() {
    return JSON.parse(JSON.stringify({ 线: 地形约束.线, 面: 地形约束.面 }));
  }

  function 地形恢复约束快照(快照) {
    const 新 = JSON.parse(JSON.stringify(快照 || { 线: [], 面: [] }));
    地形约束 = {
      线: Array.isArray(新.线) ? 新.线 : [],
      面: Array.isArray(新.面) ? 新.面 : [],
    };
  }

  function 地形历史重置() {
    地形历史栈 = [地形约束存()];
    地形历史位 = 0;
  }

  // 所有会修改约束的地形操作在完成时调用：压入地形撤回栈 + 记全局历史/保存。
  function 地形提交() {
    if (!地形模式) { 记历史(); return; }
    if (地形历史位 < 0 || !地形历史栈.length) 地形历史重置();
    const 快照 = 地形约束存();
    if (地形历史位 < 地形历史栈.length - 1) 地形历史栈.length = 地形历史位 + 1;
    地形历史栈.push(快照);
    if (地形历史栈.length > 地形历史上限) 地形历史栈.shift();
    地形历史位 = 地形历史栈.length - 1;
    记历史();
    阶段1失效('约束已变更，请重新预览');
  }

  function 地形应用历史快照() {
    地形结束所有交互();
    地形草稿 = null;
    地形版本++;
    记历史();
    阶段1失效('约束已变更，请重新预览');
    地形更新顶栏();
    排画地形();
  }

  function 地形撤销() {
    if (!地形模式) return false;
    if (地形点拖拽 || 地形高度拖拽 || 地形擦除) return false;
    // 未完成的草稿不算一次提交：先取消草稿，再下一次撤回才回退已完成的约束。
    if (地形草稿) {
      地形草稿 = null;
      排画地形();
      更新光标();
      return true;
    }
    if (!地形历史栈.length || 地形历史位 <= 0) return false;
    地形历史位--;
    地形恢复约束快照(地形历史栈[地形历史位]);
    地形应用历史快照();
    return true;
  }

  function 地形重做() {
    if (!地形模式) return false;
    if (地形点拖拽 || 地形高度拖拽 || 地形擦除) return false;
    if (地形草稿) 地形草稿 = null;
    if (地形历史位 >= 地形历史栈.length - 1) return false;
    地形历史位++;
    地形恢复约束快照(地形历史栈[地形历史位]);
    地形应用历史快照();
    return true;
  }

  /* ══ 阶段 1 客户端：底面提取、Worker 调度、进度窗、预览与冲突报告 ══ */

  // 球面环绕数：P 在环内时切平面方向角累计约 ±2π，环外约 0；跨日期变更线/极区/环方向稳定。
  function 阶段1环含点(p, 环向) {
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

  function 阶段1层环到世界(层, 环) {
    const 模 = 层.模型, 摆 = 层.摆位 || 默认摆位();
    const 高 = Math.max(1e-9, 模.元 && 模.元.高 ? 模.元.高 : 1);
    const 缩 = Number(摆.角径) / 高;
    const 扫 = Number(摆.弯曲) || 0;
    const 弯 = 扫 ? 环.map((p) => 弯点(p, 扫, ...弯宽高(模))) : 环;
    const 球 = K.贴球面(弯, [Number(摆.经度) || 0, Number(摆.纬度) || 0], 缩, -(Number(摆.旋转) || 0));
    return 球.map((p) => [K.规范经度(p[0]), p[1]]);
  }

  function 阶段1色白不白(色串) {
    const rgba = 取颜色RGBA(色串, null);
    if (!rgba) return { 可用: false, 白: false };
    const [r, g, b, a] = rgba;
    const 最大 = Math.max(r, g, b), 最小 = Math.min(r, g, b), 亮 = (最大 + 最小) / 2;
    const 差 = 最大 - 最小;
    const 饱 = 差 < 1e-9 ? 0 : 差 / Math.max(1e-9, 1 - Math.abs(2 * 亮 - 1));
    return { 可用: a > 0.02, 白: 亮 >= 0.90 && 饱 <= 0.10 };
  }

  // 读取已有填充面（含洞）；白色且环绕极点的面组判为冰盖。只把世界环/冰盖标记发给 Worker。
  function 阶段1收集底面() {
    const 底面们 = [];
    let 面层数 = 0, 组数 = 0, 冰盖面数 = 0;
    for (const 层 of 图层表) {
      const 模 = 层 && 层.模型;
      if (!模 || 是图模型(模) || !模.填充 || !Array.isArray(模.环) || !模.环.length) continue;
      const 色 = 阶段1色白不白(模.填充);
      if (!色.可用) continue;
      let 用 = 0;
      for (const 组 of 取面组(模)) {
        const 外模 = 模.环[组.外];
        if (!外模 || 外模.length < 3) continue;
        const 外环 = 阶段1层环到世界(层, 外模);
        if (外环.length < 3) continue;
        const 外向量 = 外环.map((p) => K.向量(p[0], p[1]));
        const 含北 = 阶段1环含点([0, 0, 1], 外向量);
        const 含南 = 阶段1环含点([0, 0, -1], 外向量);
        const 洞们 = [];
        for (const di of 组.洞 || []) {
          const 洞模 = 模.环[di];
          if (!洞模 || 洞模.length < 3) continue;
          const 环 = 阶段1层环到世界(层, 洞模);
          if (环.length >= 3) 洞们.push(环);
        }
        const 冰盖 = !!(色.白 && (含北 || 含南));
        if (冰盖) 冰盖面数++;
        底面们.push({ 层名: 层.名 || 层.id, 外环, 洞们, 冰盖 });
        用++; 组数++;
      }
      if (用) 面层数++;
    }
    return { 底面们, 面层数, 组数, 冰盖面数 };
  }

  /* ── Worker 调度 ── */

  function 阶段1取工人() {
    if (阶段1工人) return 阶段1工人;
    const w = new Worker('js/地形计算Worker.js?v=' + encodeURIComponent(地图脚本版本));
    w.onmessage = (事件) => {
      const m = 事件.data || {};
      if (m.类型 === '进度') { 阶段1进度消息(m); return; }
      if (m.类型 === '查询结果') {
        const cb = 阶段1查询待.get(m.请求);
        if (cb) { 阶段1查询待.delete(m.请求); cb(m.值 || null); }
        return;
      }
      if (m.类型 === '完成') { 阶段1收到完成(m); return; }
      if (m.类型 === '错误') { 阶段1收到错误(m.请求, m.消息 || '未知错误'); return; }
    };
    w.onerror = (事件) => {
      阶段1工人 = null;
      阶段1收到错误(阶段1当前请求 ? 阶段1当前请求.请求 : null, '本地计算线程错误：' + (事件 && 事件.message ? 事件.message : '未知错误'));
    };
    阶段1工人 = w;
    return w;
  }

  function 阶段1时长文(ms) {
    if (ms == null || !isFinite(Number(ms))) return '—';
    const v = Number(ms);
    return v < 1000 ? Math.round(v) + 'ms' : (v / 1000).toFixed(2) + 's';
  }

  function 阶段1进度重置(定义们) {
    const 步骤们 = Array.isArray(定义们) && 定义们.length ? 定义们 : 阶段1步骤定义;
    阶段1当前步骤定义 = 步骤们;
    阶段1进度完成 = false;
    阶段1进度开始 = performance.now();
    阶段1步骤状态 = 步骤们.map((d) => ({ ...d, 状态: '等待', 进度: 0, 耗时: null, 说明: '' }));
    if (阶段1进度表体) {
      阶段1进度表体.textContent = '';
      for (const st of 阶段1步骤状态) {
        const row = document.createElement('div');
        row.className = '地形进度行';
        const 名 = document.createElement('span');
        名.className = '地形进度项名';
        名.textContent = st.名;
        名.title = st.名;
        const 态 = document.createElement('span');
        态.className = '地形进度项态';
        态.textContent = '等待';
        const 进 = document.createElement('span');
        进.className = '地形进度项进';
        进.textContent = '—';
        const 时 = document.createElement('span');
        时.className = '地形进度项时';
        时.textContent = '—';
        row.append(名, 态, 进, 时);
        阶段1进度表体.appendChild(row);
        st.el = { 态, 进, 时 };
      }
    }
    if (阶段1进度条) 阶段1进度条.style.width = '0%';
    if (阶段1进度百分比) 阶段1进度百分比.textContent = '0%';
    if (阶段1进度已用) 阶段1进度已用.textContent = '0.0s';
    if (阶段1进度格数) 阶段1进度格数.textContent = (2 + 120 * Math.pow(7, 4)).toLocaleString('en-US');
    if (阶段1进度运行) {
      const 核 = (typeof navigator !== 'undefined' && navigator.hardwareConcurrency) || 1;
      阶段1进度运行.textContent = String(核);
    }
    if (阶段1进度日志) 阶段1进度日志.textContent = '正在启动本地计算线程…';
    if (阶段1进度取消钮) { 阶段1进度取消钮.hidden = false; 阶段1进度取消钮.disabled = false; 阶段1进度取消钮.textContent = '取消'; }
    if (阶段1进度完成钮) { 阶段1进度完成钮.hidden = true; 阶段1进度完成钮.disabled = false; 阶段1进度完成钮.textContent = '查看预览'; }
    if (阶段1进度遮罩) 阶段1进度遮罩.hidden = false;
    if (阶段1进度计时) clearInterval(阶段1进度计时);
    阶段1进度计时 = setInterval(() => {
      if (阶段1进度已用) 阶段1进度已用.textContent = ((performance.now() - 阶段1进度开始) / 1000).toFixed(1) + 's';
    }, 100);
  }

  function 阶段1刷总进度() {
    let p = 0;
    for (const st of 阶段1步骤状态) p += st.权重 * ((st.状态 === '完成' || st.状态 === '跳过') ? 1 : (st.进度 || 0));
    p = Math.max(0, Math.min(1, p));
    if (阶段1进度条) 阶段1进度条.style.width = (p * 100).toFixed(1) + '%';
    if (阶段1进度百分比) 阶段1进度百分比.textContent = Math.round(p * 100) + '%';
  }

  function 阶段1进度消息(m) {
    if (!阶段1当前请求 || m.请求 !== 阶段1当前请求.请求) return;
    const st = 阶段1步骤状态.find((x) => x.键 === m.步骤);
    if (st) {
      st.状态 = m.状态 || '计算中';
      st.进度 = (st.状态 === '完成' || st.状态 === '跳过') ? 1 : Math.max(0, Math.min(1, Number(m.进度) || 0));
      if (m.耗时 != null) st.耗时 = m.耗时;
      if (m.说明) st.说明 = m.说明;
      if (st.el) {
        st.el.态.textContent = st.状态;
        st.el.态.className = '地形进度项态 ' + st.状态;
        st.el.进.textContent = st.状态 === '等待' ? '—' : Math.round(st.进度 * 100) + '%';
        st.el.时.textContent = 阶段1时长文(st.耗时);
      }
      if (st.键 === '格网' && st.状态 === '完成' && 阶段1进度格数) 阶段1进度格数.textContent = '288,122';
    }
    if (m.说明 && 阶段1进度日志) 阶段1进度日志.textContent = m.说明;
    阶段1刷总进度();
  }

  function 阶段1进度结束(文) {
    if (阶段1进度计时) { clearInterval(阶段1进度计时); 阶段1进度计时 = 0; }
    if (阶段1进度已用) 阶段1进度已用.textContent = ((performance.now() - 阶段1进度开始) / 1000).toFixed(1) + 's';
    阶段1进度完成 = true;
    for (const st of 阶段1步骤状态) {
      if (st.状态 !== '完成') {
        st.状态 = st.状态 === '等待' ? '跳过' : '完成';
        st.进度 = 1;
        if (st.el) {
          st.el.态.textContent = st.状态;
          st.el.态.className = '地形进度项态 ' + st.状态;
          st.el.进.textContent = '100%';
          st.el.时.textContent = 阶段1时长文(st.耗时);
        }
      }
    }
    阶段1刷总进度();
    if (阶段1进度条) 阶段1进度条.style.width = '100%';
    if (阶段1进度百分比) 阶段1进度百分比.textContent = '100%';
    if (阶段1进度日志) 阶段1进度日志.textContent = 文 || '计算完成';
    if (阶段1进度取消钮) 阶段1进度取消钮.hidden = true;
    if (阶段1进度完成钮) { 阶段1进度完成钮.hidden = false; 阶段1进度完成钮.disabled = false; 阶段1进度完成钮.textContent = '查看预览'; }
  }

  function 阶段1进度失败(消息) {
    if (阶段1进度计时) { clearInterval(阶段1进度计时); 阶段1进度计时 = 0; }
    if (阶段1进度已用) 阶段1进度已用.textContent = ((performance.now() - 阶段1进度开始) / 1000).toFixed(1) + 's';
    for (const st of 阶段1步骤状态) {
      if (st.状态 === '计算中') {
        st.状态 = '错误';
        if (st.el) { st.el.态.textContent = '错误'; st.el.态.className = '地形进度项态 错误'; }
      }
    }
    if (阶段1进度日志) 阶段1进度日志.textContent = '计算失败：' + 消息;
    if (阶段1进度取消钮) 阶段1进度取消钮.hidden = true;
    if (阶段1进度完成钮) { 阶段1进度完成钮.hidden = false; 阶段1进度完成钮.disabled = false; 阶段1进度完成钮.textContent = '关闭'; }
  }

  function 阶段1收到完成(m) {
    const 当前 = 阶段1当前请求;
    if (!当前 || 当前.请求 !== m.请求) return;
    阶段1当前请求 = null;
    阶段1计算中 = false;
    const 摘要 = m.摘要 || {};
    const 结果 = Object.assign({ 序号: ++阶段1结果序号, 时间: Date.now() }, 摘要, {
      目标格Id们: Array.isArray(m.目标格Id们) ? m.目标格Id们 : [],
      目标带们: m.目标带们 instanceof Uint8Array ? m.目标带们 : new Uint8Array(0),
    });
    阶段1结果 = 结果;
    const 建阶段2结果 = (析) => Object.assign({ 序号: ++阶段2结果序号, 时间: Date.now() }, 析 || {}, {
      粗模格Id们: Array.isArray(m.粗模格Id们) ? m.粗模格Id们 : [],
      粗模带们: m.粗模带们 instanceof Uint8Array ? m.粗模带们 : new Uint8Array(0),
      粗模贴图宽: Number(m.粗模贴图宽) || 0,
      粗模贴图高: Number(m.粗模贴图高) || 0,
      粗模贴图数据: m.粗模贴图数据 instanceof Uint8ClampedArray ? m.粗模贴图数据 : new Uint8ClampedArray(0),
    });
    if (m.阶段 === 2) {
      阶段3结果 = null;
      阶段3预览开 = false;
      阶段3清除预览缓存();
      const 结果2 = 建阶段2结果(m.阶段2摘要);
      阶段2结果 = 结果2;
      const 总耗时 = (结果.耗时 || 0) + (结果2.耗时 || 0);
      const 范围 = Array.isArray(结果2.升降范围) ? (Math.round(结果2.升降范围[0]) + '~' + Math.round(结果2.升降范围[1]) + 'm') : '—';
      阶段1进度结束('计算完成 · 用时 ' + (总耗时 / 1000).toFixed(2) + 's · 板块 ' + 结果2.板块数 + ' · 升降 ' + 范围 + ' · 报告 ' + 阶段真实冲突数(结果2) + ' 项');
      阶段1状态文 = '';
      阶段2应用结果(结果2);
      if (当前.resolve) 当前.resolve(阶段2摘要(结果2));
      return;
    }
    if (m.阶段 === 3) {
      const 结果2 = 建阶段2结果(m.阶段2摘要);
      阶段2结果 = 结果2;
      const 析3 = m.阶段3摘要 || {};
      const 结果3 = Object.assign({ 序号: ++阶段3结果序号, 时间: Date.now() }, 析3, {
        贴图宽: Number(m.贴图宽) || 0,
        贴图高: Number(m.贴图高) || 0,
        贴图数据: m.贴图数据 instanceof Uint8ClampedArray ? m.贴图数据 : new Uint8ClampedArray(0),
      });
      阶段3结果 = 结果3;
      const 总耗时 = (结果.耗时 || 0) + (结果2.耗时 || 0) + (结果3.耗时 || 0);
      const 范围 = Array.isArray(结果3.实际高程范围) ? (Math.round(结果3.实际高程范围[0]) + '~' + Math.round(结果3.实际高程范围[1]) + 'm') : '—';
      阶段1进度结束('计算完成 · 用时 ' + (总耗时 / 1000).toFixed(2) + 's · 板块 ' + 结果2.板块数 + ' · 高程 ' + 范围 + ' · 报告 ' + 阶段真实冲突数(结果3) + ' 项');
      阶段1状态文 = '';
      阶段3应用结果(结果3);
      if (当前.resolve) 当前.resolve(阶段3摘要(结果3));
      return;
    }
    阶段2结果 = null;
    阶段2预览开 = false;
    阶段2清除预览缓存();
    阶段3结果 = null;
    阶段3预览开 = false;
    阶段3清除预览缓存();
    阶段1进度结束('计算完成 · 用时 ' + ((结果.耗时 || 0) / 1000).toFixed(2) + 's · 目标格 ' + 结果.目标格数 + ' · 报告 ' + 阶段真实冲突数(结果) + ' 项');
    阶段1状态文 = '';
    阶段1应用结果(结果);
    if (当前.resolve) 当前.resolve(阶段1摘要(结果));
  }

  function 阶段1收到错误(请求, 消息) {
    const 当前 = 阶段1当前请求;
    if (!当前 || (请求 != null && 当前.请求 !== 请求)) return;
    阶段1当前请求 = null;
    阶段1计算中 = false;
    阶段1进度失败(消息);
    阶段1状态文 = '计算失败：' + 消息;
    阶段1更新界面();
    if (当前.reject) 当前.reject(new Error(消息));
  }

  function 阶段1执行() {
    if (阶段1计算中) return Promise.resolve(阶段1摘要(阶段1结果));
    let 底面;
    try { 底面 = 阶段1收集底面(); }
    catch (错) {
      阶段1状态文 = '计算失败：' + (错 && 错.message ? 错.message : 错);
      阶段1更新界面();
      return Promise.reject(错);
    }
    const 约束 = 地形导出().约束;
    const 底面统计 = { 层数: 底面.面层数, 组数: 底面.组数, 冰盖面数: 底面.冰盖面数 };
    阶段1计算中 = true;
    阶段1状态文 = '';
    阶段1进度重置(阶段1步骤定义);
    const 请求 = ++阶段1请求号;
    return new Promise((resolve, reject) => {
      阶段1当前请求 = { 请求, resolve, reject };
      let w;
      try { w = 阶段1取工人(); }
      catch (错) {
        阶段1收到错误(请求, '无法创建本地计算线程：' + (错 && 错.message ? 错.message : 错));
        return;
      }
      w.postMessage({ 命令: '阶段1', 请求, 底面们: 底面.底面们, 约束, 底面统计 });
    });
  }

  function 阶段2执行() {
    if (阶段1计算中) return Promise.resolve(阶段2摘要(阶段2结果));
    let 底面;
    try { 底面 = 阶段1收集底面(); }
    catch (错) {
      阶段1状态文 = '计算失败：' + (错 && 错.message ? 错.message : 错);
      阶段1更新界面();
      return Promise.reject(错);
    }
    const 约束 = 地形导出().约束;
    const 底面统计 = { 层数: 底面.面层数, 组数: 底面.组数, 冰盖面数: 底面.冰盖面数 };
    阶段1计算中 = true;
    阶段1状态文 = '';
    阶段1进度重置(阶段2步骤定义);
    const 请求 = ++阶段1请求号;
    return new Promise((resolve, reject) => {
      阶段1当前请求 = { 请求, resolve, reject };
      let w;
      try { w = 阶段1取工人(); }
      catch (错) {
        阶段1收到错误(请求, '无法创建本地计算线程：' + (错 && 错.message ? 错.message : 错));
        return;
      }
      w.postMessage({ 命令: '阶段2', 请求, 底面们: 底面.底面们, 约束, 底面统计 });
    });
  }

  function 阶段3执行() {
    if (阶段1计算中) return Promise.resolve(阶段3摘要(阶段3结果));
    let 底面;
    try { 底面 = 阶段1收集底面(); }
    catch (错) {
      阶段1状态文 = '计算失败：' + (错 && 错.message ? 错.message : 错);
      阶段1更新界面();
      return Promise.reject(错);
    }
    const 约束 = 地形导出().约束;
    const 底面统计 = { 层数: 底面.面层数, 组数: 底面.组数, 冰盖面数: 底面.冰盖面数 };
    阶段1计算中 = true;
    阶段1状态文 = '';
    阶段1进度重置(阶段3步骤定义);
    const 请求 = ++阶段1请求号;
    return new Promise((resolve, reject) => {
      阶段1当前请求 = { 请求, resolve, reject };
      let w;
      try { w = 阶段1取工人(); }
      catch (错) {
        阶段1收到错误(请求, '无法创建本地计算线程：' + (错 && 错.message ? 错.message : 错));
        return;
      }
      w.postMessage({ 命令: '阶段3', 请求, 底面们: 底面.底面们, 约束, 底面统计 });
    });
  }

  function 阶段1取消计算() {
    if (!阶段1计算中) return;
    const 当前 = 阶段1当前请求;
    阶段1当前请求 = null;
    阶段1计算中 = false;
    if (阶段1工人) { 阶段1工人.terminate(); 阶段1工人 = null; }
    for (const [, cb] of 阶段1查询待) cb(null);
    阶段1查询待.clear();
    if (阶段1进度计时) { clearInterval(阶段1进度计时); 阶段1进度计时 = 0; }
    if (阶段1进度遮罩) 阶段1进度遮罩.hidden = true;
    阶段1状态文 = '已取消';
    阶段1结果 = null;
    阶段1预览开 = false;
    阶段1清除预览缓存();
    阶段2结果 = null;
    阶段2预览开 = false;
    阶段2清除预览缓存();
    阶段3结果 = null;
    阶段3预览开 = false;
    阶段3清除预览缓存();
    if (阶段1报告面板) 阶段1报告面板.hidden = true;
    阶段1更新界面();
    if (地形模式) 画地形();
    if (当前 && 当前.reject) 当前.reject(new Error('已取消'));
  }

  function 阶段1查询(lon, lat) {
    if ((!阶段1结果 && !阶段2结果 && !阶段3结果) || !阶段1工人) return Promise.resolve(null);
    const 请求 = ++阶段1查询号;
    return new Promise((resolve) => {
      const 超时 = setTimeout(() => {
        if (阶段1查询待.has(请求)) { 阶段1查询待.delete(请求); resolve(null); }
      }, 5000);
      阶段1查询待.set(请求, (值) => { clearTimeout(超时); resolve(值); });
      try { 阶段1工人.postMessage({ 命令: '查询', 请求, lon, lat }); }
      catch (错) { clearTimeout(超时); 阶段1查询待.delete(请求); resolve(null); }
    });
  }

  function 阶段1摘要(结果 = 阶段1结果) {
    if (!结果) return null;
    return {
      序号: 结果.序号, 时间: 结果.时间, 耗时: 结果.耗时, 格层: 结果.格层, 格数: 结果.格数,
      掩膜统计: { ...结果.掩膜统计 }, 底面统计: { ...结果.底面统计 }, 目标格数: 结果.目标格数,
      覆盖统计: { ...结果.覆盖统计 }, 约束统计: { ...结果.约束统计 },
      目标范围: 结果.目标范围, 格网统计: { ...结果.格网统计 },
      分项耗时: 结果.分项耗时 ? { ...结果.分项耗时 } : null,
      格网缓存: !!结果.格网缓存,
      报告数: 阶段真实冲突数(结果),
      冲突们: (结果.冲突们 || []).map((x) => ({ ...x })),
    };
  }

  /* ── 目标高程预览（res4 色带位图） ── */

  function 阶段1清除预览缓存() {
    if (阶段1预览计时) { clearTimeout(阶段1预览计时); 阶段1预览计时 = 0; 阶段1预览待键 = ''; }
    阶段1预览缓存 = { 键: '', 位图: null, 格数: 0 };
  }

  function 阶段1预览键() {
    if (!阶段1结果) return '';
    return 阶段1结果.序号 + '|' + 阶段1结果.时间 + '|' + 地形网格键();
  }

  function 阶段1重建预览() {
    if (!阶段1预览开 || !阶段1结果 || !地形画布) return;
    const 键 = 阶段1预览键();
    const 结果 = 阶段1结果;
    const 起 = performance.now();
    const 带路径 = new Map();
    let 格数 = 0;
    const 球 = 投影项.球;
    const 半周 = 球 ? 0 : Math.PI * 基准() * 视图.倍率;
    const Id们 = 结果.目标格Id们 || [], 带们 = 结果.目标带们 || [];
    for (let k = 0; k < Id们.length; k++) {
      const cell = Id们[k];
      let 边;
      try { 边 = window.h3.cellToBoundary(cell); } catch (错) { continue; }
      const 屏 = [];
      let 可 = true, 上 = null;
      for (const [lat, lon] of 边) {
        if (!地形经纬可见(lon, lat)) { 可 = false; break; }
        const s = 地形经纬到屏([lon, lat]);
        if (!s) { 可 = false; break; }
        if (上 && !球 && Math.abs(s[0] - 上[0]) > 半周) { 可 = false; break; }
        屏.push(s); 上 = s;
      }
      if (!可 || 屏.length < 3) continue;
      if (!球 && Math.abs(屏[0][0] - 上[0]) > 半周) continue;
      const 带 = 带们[k] == null ? 地形高度带索引(0) : 带们[k];
      let 路径 = 带路径.get(带);
      if (!路径) { 路径 = new Path2D(); 带路径.set(带, 路径); }
      路径.moveTo(屏[0][0], 屏[0][1]);
      for (let i = 1; i < 屏.length; i++) 路径.lineTo(屏[i][0], 屏[i][1]);
      路径.closePath();
      格数++;
    }
    const 位图 = document.createElement('canvas');
    位图.width = 地形画布.width;
    位图.height = 地形画布.height;
    const 位上 = 位图.getContext('2d');
    if (位上) {
      位上.setTransform(dpr, 0, 0, dpr, 0, 0);
      位上.globalAlpha = 0.95;
      for (const [带, 路径] of 带路径) {
        位上.fillStyle = 地形高度色带[带].色;
        位上.fill(路径);
      }
    }
    阶段1预览缓存 = { 键, 位图, 格数, 耗时: +(performance.now() - 起).toFixed(1) };
  }

  function 排阶段1预览重建() {
    const 键 = 阶段1预览键();
    if (阶段1预览计时 && 阶段1预览待键 === 键) return;
    if (阶段1预览计时) clearTimeout(阶段1预览计时);
    阶段1预览待键 = 键;
    阶段1预览计时 = setTimeout(() => {
      阶段1预览计时 = 0; 阶段1预览待键 = '';
      if (!地形模式 || !阶段1预览开 || !阶段1结果) return;
      阶段1重建预览();
      if (地形模式) 画地形();
    }, 80);
  }

  function 地形画预览层(目标) {
    if (!阶段1预览开 || !阶段1结果) return;
    const 键 = 阶段1预览键();
    if (阶段1预览缓存.键 !== 键 || !阶段1预览缓存.位图) { 排阶段1预览重建(); return; }
    const [宽, 高] = 尺寸();
    目标.drawImage(阶段1预览缓存.位图, 0, 0, 宽, 高);
  }

  /* ── 阶段 2 粗模预览（res4 色带位图） ── */

  function 阶段2清除预览缓存() {
    if (阶段2预览计时) { clearTimeout(阶段2预览计时); 阶段2预览计时 = 0; 阶段2预览待键 = ''; }
    阶段2预览缓存 = { 键: '', 位图: null, 格数: 0 };
  }

  function 阶段2预览键() {
    if (!阶段2结果) return '';
    return 阶段2结果.序号 + '|' + 阶段2结果.时间 + '|' + 地形网格键();
  }

  function 阶段2重建预览() {
    if (!阶段2预览开 || !阶段2结果 || !地形画布) return;
    const 键 = 阶段2预览键();
    const 结果 = 阶段2结果;
    const 起 = performance.now();
    const 带路径 = new Map();
    let 格数 = 0;
    const 球 = 投影项.球;
    const 半周 = 球 ? 0 : Math.PI * 基准() * 视图.倍率;
    const Id们 = 结果.粗模格Id们 || [], 带们 = 结果.粗模带们 || [];
    for (let k = 0; k < Id们.length; k++) {
      const cell = Id们[k];
      let 边;
      try { 边 = window.h3.cellToBoundary(cell); } catch (错) { continue; }
      const 屏 = [];
      let 可 = true, 上 = null;
      for (const [lat, lon] of 边) {
        if (!地形经纬可见(lon, lat)) { 可 = false; break; }
        const s = 地形经纬到屏([lon, lat]);
        if (!s) { 可 = false; break; }
        if (上 && !球 && Math.abs(s[0] - 上[0]) > 半周) { 可 = false; break; }
        屏.push(s); 上 = s;
      }
      if (!可 || 屏.length < 3) continue;
      if (!球 && Math.abs(屏[0][0] - 上[0]) > 半周) continue;
      const 带 = 带们[k] == null ? 5 : 带们[k];
      let 路径 = 带路径.get(带);
      if (!路径) { 路径 = new Path2D(); 带路径.set(带, 路径); }
      路径.moveTo(屏[0][0], 屏[0][1]);
      for (let i = 1; i < 屏.length; i++) 路径.lineTo(屏[i][0], 屏[i][1]);
      路径.closePath();
      格数++;
    }
    const 位图 = document.createElement('canvas');
    位图.width = 地形画布.width;
    位图.height = 地形画布.height;
    const 位上 = 位图.getContext('2d');
    if (位上) {
      位上.setTransform(dpr, 0, 0, dpr, 0, 0);
      位上.globalAlpha = 0.9;
      for (const [带, 路径] of 带路径) {
        位上.fillStyle = 阶段2色带[带] ? 阶段2色带[带].色 : '#e8e1d4';
        位上.fill(路径);
      }
    }
    阶段2预览缓存 = { 键, 位图, 格数, 耗时: +(performance.now() - 起).toFixed(1) };
  }

  function 排阶段2预览重建() {
    const 键 = 阶段2预览键();
    if (阶段2预览计时 && 阶段2预览待键 === 键) return;
    if (阶段2预览计时) clearTimeout(阶段2预览计时);
    阶段2预览待键 = 键;
    阶段2预览计时 = setTimeout(() => {
      阶段2预览计时 = 0; 阶段2预览待键 = '';
      if (!地形模式 || !阶段2预览开 || !阶段2结果) return;
      阶段2重建预览();
      if (地形模式) 画地形();
    }, 80);
  }

  function 地形画阶段2预览层(目标) {
    if (!阶段2预览开 || !阶段2结果) return;
    const 键 = 阶段2预览键();
    if (阶段2预览缓存.键 !== 键) 排阶段2预览重建();
    if (!阶段2预览缓存.位图) return;
    const [宽, 高] = 尺寸();
    目标.drawImage(阶段2预览缓存.位图, 0, 0, 宽, 高);
  }

  function 阶段2摘要(结果 = 阶段2结果) {
    if (!结果) return null;
    return {
      序号: 结果.序号, 时间: 结果.时间, 耗时: 结果.耗时,
      板块数: 结果.板块数, 核心板数: 结果.核心板数, 线侧板数: 结果.线侧板数, 自动板块数: 结果.自动板块数,
      板块们: (结果.板块们 || []).map((x) => ({
        ...x, 来源: Array.isArray(x.来源) ? x.来源.slice() : [],
        欧拉极: Array.isArray(x.欧拉极) ? x.欧拉极.slice() : null,
      })),
      线约束: { ...(结果.线约束 || {}) },
      边界边数: 结果.边界边数, 最大相对速度: 结果.最大相对速度,
      边界类型统计: { ...(结果.边界类型统计 || {}) },
      升降范围: Array.isArray(结果.升降范围) ? 结果.升降范围.slice() : null,
      粗模格数: 结果.粗模格数,
      线引导格数: 结果.线引导格数, 线在核心内格数: 结果.线在核心内格数,
      约束统计: { ...(结果.约束统计 || {}) },
      分项耗时: 结果.分项耗时 ? { ...结果.分项耗时 } : null,
      报告数: 阶段真实冲突数(结果),
      冲突们: (结果.冲突们 || []).map((x) => ({ ...x })),
    };
  }

  function 阶段3摘要(结果 = 阶段3结果) {
    if (!结果) return null;
    return {
      序号: 结果.序号, 时间: 结果.时间, 耗时: 结果.耗时,
      格数: 结果.格数, 格层: 结果.格层,
      实际高程范围: Array.isArray(结果.实际高程范围) ? 结果.实际高程范围.slice() : null,
      陆地范围: Array.isArray(结果.陆地范围) ? 结果.陆地范围.slice() : null,
      海洋范围: Array.isArray(结果.海洋范围) ? 结果.海洋范围.slice() : null,
      冰盖范围: Array.isArray(结果.冰盖范围) ? 结果.冰盖范围.slice() : null,
      高程预览格数: 结果.高程预览格数,
      陆地起伏度: 结果.陆地起伏度,
      水文: { ...(结果.水文 || {}) },
      冰盖: { ...(结果.冰盖 || {}) },
      预览贴图: Array.isArray(结果.预览贴图) ? 结果.预览贴图.slice() : null,
      目标偏差: { ...(结果.目标偏差 || {}) },
      软约束: { ...(结果.软约束 || {}) },
      分项耗时: 结果.分项耗时 ? { ...结果.分项耗时 } : null,
      报告数: 阶段真实冲突数(结果),
      冲突们: (结果.冲突们 || []).map((x) => ({ ...x })),
    };
  }

  /* ── 阶段 3 实际高程预览（res4 高程色带位图） ── */

  function 阶段3清除预览缓存() {
    if (阶段3预览计时) { clearTimeout(阶段3预览计时); 阶段3预览计时 = 0; 阶段3预览待键 = ''; }
    阶段3预览缓存 = { 键: '', 位图: null, 格数: 0 };
  }

  function 阶段3预览键() {
    if (!阶段3结果) return '';
    return 阶段3结果.序号 + '|' + 阶段3结果.时间;
  }

  function 阶段GL按投影画当前贴图() {
    if (!window.地形预览 || !地形预览.可用()) return;
    const [宽, 高] = 尺寸();
    if (投影项.球) {
      const M = 球矩阵();
      const 列 = new Float32Array([
        M[0][0], M[1][0], M[2][0],
        M[0][1], M[1][1], M[2][1],
        M[0][2], M[1][2], M[2][2],
      ]);
      地形预览.画球(列, 球基准() * 视图.倍率, 宽 / 2, 高 / 2, 宽, 高, 视图.转角 || 0);
    } else {
      const 投影函数 = (lon, lat) => 投影([lon, lat]);
      地形预览.画平(投影函数, 宽, 高);
    }
  }

  function 阶段2上传贴图(r) {
    if (!r || !window.地形预览 || !地形预览.可用()) return false;
    const ok = 地形预览.设图(r.粗模贴图宽, r.粗模贴图高, r.粗模贴图数据);
    if (ok) 阶段2预览缓存 = { 键: 阶段2预览键(), 位图: true, 格数: r.粗模格数 || 0 };
    return ok;
  }

  function 阶段3上传贴图(r) {
    if (!r || !window.地形预览 || !地形预览.可用()) return false;
    const ok = 地形预览.设图(r.贴图宽, r.贴图高, r.贴图数据);
    if (ok) 阶段3预览缓存 = { 键: 阶段3预览键(), 位图: true, 格数: r.高程预览格数 || 0 };
    return ok;
  }

  function 阶段2绘制GL() {
    if (!地形模式 || !阶段2预览开 || !阶段2结果) { if (window.地形预览) 地形预览.隐藏(); return; }
    if (!window.地形预览 || !地形预览.可用()) return;
    if (!阶段2预览缓存.位图) 阶段2上传贴图(阶段2结果);
    阶段GL按投影画当前贴图();
  }

  function 阶段3绘制GL() {
    if (!地形模式 || !阶段3预览开 || !阶段3结果) { if (window.地形预览) 地形预览.隐藏(); return; }
    if (!window.地形预览 || !地形预览.可用()) return;
    if (!阶段3预览缓存.位图) 阶段3上传贴图(阶段3结果);
    阶段GL按投影画当前贴图();
  }

  function 阶段预览绘制GL() {
    if (!window.地形预览 || !地形预览.可用()) return;
    if (阶段3预览开) 阶段3绘制GL();
    else if (阶段2预览开) 阶段2绘制GL();
    else 地形预览.隐藏();
  }

  /* ── 预览工具条与报告面板 ── */

  function 阶段当前结果() {
    if (阶段3预览开 && 阶段3结果) return 阶段3结果;
    if (阶段2预览开 && 阶段2结果) return 阶段2结果;
    if (阶段1预览开 && 阶段1结果) return 阶段1结果;
    return 阶段3结果 || 阶段2结果 || 阶段1结果;
  }

  // 报告面板只列真正需要处理的冲突/错误；构建原理/软约束说明等常规信息不展示
  function 阶段真实冲突们(结果) {
    const 列 = 结果 && Array.isArray(结果.冲突们) ? 结果.冲突们 : [];
    return 列.filter((项) => 项 && (项.级 === '冲突' || 项.级 === '错误'));
  }
  function 阶段真实冲突数(结果) { return 阶段真实冲突们(结果).length; }

  function 阶段1更新界面() {
    if (!阶段1工具) return;
    if (!地形模式) {
      阶段1工具.hidden = true;
      if (阶段1报告面板) 阶段1报告面板.hidden = true;
      return;
    }
    阶段1工具.hidden = false;
    if (阶段1预览钮) {
      阶段1预览钮.textContent = 阶段1预览开 ? '关闭预览' : '预览目标高程';
      阶段1预览钮.disabled = 阶段1计算中;
    }
    if (阶段2运动钮) {
      阶段2运动钮.textContent = 阶段2预览开 ? '关闭预览' : '预览板块运动';
      阶段2运动钮.disabled = 阶段1计算中;
    }
    if (阶段3高程钮) {
      阶段3高程钮.textContent = 阶段3预览开 ? '关闭预览' : '预览实际高程';
      阶段3高程钮.disabled = 阶段1计算中;
    }
    if (阶段1状态) {
      let 文 = 阶段1状态文;
      if (阶段1计算中) 文 = '计算中…';
      else if (阶段3预览开 && 阶段3结果) {
        const n = 阶段真实冲突数(阶段3结果);
        const 范 = Array.isArray(阶段3结果.实际高程范围) ? (Math.round(阶段3结果.实际高程范围[0]) + '~' + Math.round(阶段3结果.实际高程范围[1]) + 'm') : '—';
        文 = '实际高程 ' + 范 + ' · 报告 ' + n;
      } else if (阶段2预览开 && 阶段2结果) {
        const n = 阶段真实冲突数(阶段2结果);
        const 范 = Array.isArray(阶段2结果.升降范围) ? (Math.round(阶段2结果.升降范围[0]) + '~' + Math.round(阶段2结果.升降范围[1]) + 'm') : '—';
        文 = '板块 ' + 阶段2结果.板块数 + ' · 升降 ' + 范 + ' · 报告 ' + n;
      } else if (阶段3结果) {
        const n = 阶段真实冲突数(阶段3结果);
        const 范 = Array.isArray(阶段3结果.实际高程范围) ? (Math.round(阶段3结果.实际高程范围[0]) + '~' + Math.round(阶段3结果.实际高程范围[1]) + 'm') : '—';
        文 = '实际高程 ' + 范 + ' · 报告 ' + n;
      } else if (阶段2结果) {
        const n = 阶段真实冲突数(阶段2结果);
        const 范 = Array.isArray(阶段2结果.升降范围) ? (Math.round(阶段2结果.升降范围[0]) + '~' + Math.round(阶段2结果.升降范围[1]) + 'm') : '—';
        文 = '板块 ' + 阶段2结果.板块数 + ' · 升降 ' + 范 + ' · 报告 ' + n;
      } else if (阶段1结果) {
        文 = '目标格 ' + 阶段1结果.目标格数 + ' · 报告 ' + 阶段真实冲突数(阶段1结果);
      }
      阶段1状态.textContent = 文;
    }
    if (阶段1报告钮) {
      const 活 = 阶段当前结果();
      const n = 阶段真实冲突数(活);
      阶段1报告钮.hidden = !n;
      阶段1报告钮.textContent = '报告 ' + n;
    }
  }

  function 阶段1刷新报告面板() {
    if (!阶段1报告列表) return;
    阶段1报告列表.textContent = '';
    const 活 = 阶段当前结果();
    const 项们 = 阶段真实冲突们(活);
    if (!项们.length) {
      const d = document.createElement('div');
      d.className = '地形冲突项 提示';
      d.textContent = '没有冲突或错误。';
      阶段1报告列表.appendChild(d);
      return;
    }
    for (const 项 of 项们) {
      const d = document.createElement('div');
      d.className = '地形冲突项 ' + (项.级 === '冲突' ? '冲突' : '提示');
      d.textContent = 项.文;
      阶段1报告列表.appendChild(d);
    }
  }

  function 阶段1失效(提示文 = '') {
    if (阶段1计算中) return;
    const 曾有 = !!(阶段1结果 || 阶段1预览开 || 阶段2结果 || 阶段2预览开 || 阶段3结果 || 阶段3预览开);
    阶段1结果 = null;
    阶段1预览开 = false;
    阶段1清除预览缓存();
    阶段2结果 = null;
    阶段2预览开 = false;
    阶段2清除预览缓存();
    阶段3结果 = null;
    阶段3预览开 = false;
    阶段3清除预览缓存();
    if (阶段1报告面板) 阶段1报告面板.hidden = true;
    阶段1状态文 = 曾有 ? (提示文 || '') : '';
    阶段1更新界面();
    if (曾有 && 地形模式) 画地形();
  }

  function 阶段1应用结果(r) {
    if (!地形模式) {
      阶段1预览开 = false;
      阶段2预览开 = false;
      阶段3预览开 = false;
      阶段1状态文 = '';
      阶段1更新界面();
      return;
    }
    阶段2预览开 = false;
    阶段3预览开 = false;
    if (window.地形预览) 地形预览.隐藏();
    阶段1预览开 = true;
    阶段1清除预览缓存();
    阶段1重建预览();
    if (阶段1报告面板) {
      const n = 阶段真实冲突数(r);
      阶段1刷新报告面板();
      阶段1报告面板.hidden = n === 0;
    }
    阶段1更新界面();
    排画地形();
  }

  function 阶段2应用结果(r) {
    if (!地形模式) {
      阶段1预览开 = false;
      阶段2预览开 = false;
      阶段3预览开 = false;
      阶段1状态文 = '';
      阶段1更新界面();
      return;
    }
    阶段1预览开 = false;
    阶段1清除预览缓存();
    阶段3预览开 = false;
    阶段3清除预览缓存();
    if (window.地形预览) 地形预览.隐藏();
    阶段2预览开 = true;
    阶段2清除预览缓存();
    if (window.地形预览 && 地形预览.可用()) 阶段2上传贴图(r);
    else 阶段2重建预览();
    if (阶段1报告面板) {
      const n = 阶段真实冲突数(r);
      阶段1刷新报告面板();
      阶段1报告面板.hidden = n === 0;
    }
    阶段1更新界面();
    排画地形();
  }

  function 阶段3应用结果(r) {
    if (!地形模式) {
      阶段1预览开 = false;
      阶段2预览开 = false;
      阶段3预览开 = false;
      阶段1状态文 = '';
      阶段1更新界面();
      return;
    }
    阶段1预览开 = false;
    阶段1清除预览缓存();
    阶段2预览开 = false;
    阶段2清除预览缓存();
    阶段3预览开 = true;
    阶段3清除预览缓存();
    阶段3上传贴图(r);
    if (阶段1报告面板) {
      const n = 阶段真实冲突数(r);
      阶段1刷新报告面板();
      阶段1报告面板.hidden = n === 0;
    }
    阶段1更新界面();
    排画地形();
  }

  function 阶段1切换预览() {
    if (阶段1计算中) return;
    if (阶段1预览开) {
      阶段1预览开 = false;
      阶段1清除预览缓存();
      if (阶段1报告面板) 阶段1报告面板.hidden = true;
      阶段1更新界面();
      if (地形模式) 画地形();
      return;
    }
    阶段2预览开 = false;
    阶段2清除预览缓存();
    阶段3预览开 = false;
    阶段3清除预览缓存();
    if (阶段1结果) {
      阶段1预览开 = true;
      阶段1清除预览缓存();
      阶段1重建预览();
      if (阶段1报告面板) {
        阶段1刷新报告面板();
        阶段1报告面板.hidden = 阶段真实冲突数(阶段1结果) === 0;
      }
      阶段1更新界面();
      if (地形模式) 画地形();
      return;
    }
    阶段1执行().catch(() => {});
  }

  function 阶段2切换预览() {
    if (阶段1计算中) return;
    if (阶段2预览开) {
      阶段2预览开 = false;
      阶段2清除预览缓存();
      if (阶段1报告面板) 阶段1报告面板.hidden = true;
      阶段1更新界面();
      if (地形模式) 画地形();
      return;
    }
    阶段1预览开 = false;
    阶段1清除预览缓存();
    阶段3预览开 = false;
    阶段3清除预览缓存();
    if (阶段2结果) {
      阶段2预览开 = true;
      阶段2清除预览缓存();
      if (window.地形预览 && 地形预览.可用()) 阶段2上传贴图(阶段2结果);
      else 阶段2重建预览();
      if (阶段1报告面板) {
        阶段1刷新报告面板();
        阶段1报告面板.hidden = 阶段真实冲突数(阶段2结果) === 0;
      }
      阶段1更新界面();
      if (地形模式) 画地形();
      return;
    }
    阶段2执行().catch(() => {});
  }

  function 阶段3切换预览() {
    if (阶段1计算中) return;
    if (阶段3预览开) {
      阶段3预览开 = false;
      阶段3清除预览缓存();
      if (window.地形预览) 地形预览.隐藏();
      if (阶段1报告面板) 阶段1报告面板.hidden = true;
      阶段1更新界面();
      if (地形模式) 画地形();
      return;
    }
    阶段1预览开 = false;
    阶段1清除预览缓存();
    阶段2预览开 = false;
    阶段2清除预览缓存();
    if (阶段3结果) {
      阶段3预览开 = true;
      阶段3清除预览缓存();
      阶段3上传贴图(阶段3结果);
      if (阶段1报告面板) {
        阶段1刷新报告面板();
        阶段1报告面板.hidden = 阶段真实冲突数(阶段3结果) === 0;
      }
      阶段1更新界面();
      if (地形模式) 画地形();
      return;
    }
    阶段3执行().catch(() => {});
  }

  if (阶段2运动钮) 阶段2运动钮.addEventListener('click', () => 阶段2切换预览());
  if (阶段3高程钮) 阶段3高程钮.addEventListener('click', () => 阶段3切换预览());
  if (阶段1报告钮) 阶段1报告钮.addEventListener('click', () => {
    if (!阶段1报告面板) return;
    if (阶段1报告面板.hidden) { 阶段1刷新报告面板(); 阶段1报告面板.hidden = false; }
    else 阶段1报告面板.hidden = true;
  });
  if (阶段1报告关) 阶段1报告关.addEventListener('click', () => { if (阶段1报告面板) 阶段1报告面板.hidden = true; });
  if (阶段1进度取消钮) 阶段1进度取消钮.addEventListener('click', () => 阶段1取消计算());
  if (阶段1进度完成钮) 阶段1进度完成钮.addEventListener('click', () => {
    if (阶段1进度遮罩) 阶段1进度遮罩.hidden = true;
  });

  function 地形导出() {
    const 出口项 = (项) => ({
      点: 项.点.map((p) => [p[0], p[1]]),
      高: 项.点.map((_, i) => (Array.isArray(项.高) && 项.高[i] !== null && 项.高[i] !== undefined && isFinite(Number(项.高[i]))) ? 地形高度钳制(Number(项.高[i])) : null),
    });
    return {
      版本: 3,
      约束: {
        线: 地形约束.线.map(出口项),
        面: 地形约束.面.map(出口项),
      },
    };
  }

  function 地形导入(数据) {
    const 新 = { 线: [], 面: [] };
    const 源 = 数据 && 数据.约束 && typeof 数据.约束 === 'object' ? 数据.约束 : null;
    const 收 = (列, 目标, 最少) => {
      if (!Array.isArray(列)) return;
      for (const 项 of 列) {
        const 原点们 = 项 && Array.isArray(项.点) ? 项.点 : null;
        if (!原点们 || 原点们.length < 最少) continue;
        const 点们 = [], 高们 = [];
        const 源高 = Array.isArray(项.高) ? 项.高 : null;
        let 好 = true;
        for (let i = 0; i < 原点们.length; i++) {
          const p = 原点们[i];
          if (!Array.isArray(p)) { 好 = false; break; }
          const 经 = Number(p[0]), 纬 = Number(p[1]);
          if (!isFinite(经) || !isFinite(纬) || Math.abs(纬) > 90) { 好 = false; break; }
          点们.push([K.规范经度(经), 纬]);
          const h = 源高 ? 源高[i] : null;
          if (h !== null && h !== undefined && isFinite(Number(h))) 高们.push(地形高度钳制(Number(h)));
          else 高们.push(null);
        }
        if (好) 目标.push({ 点: 点们, 高: 高们 });
      }
    };
    if (源) { 收(源.线, 新.线, 2); 收(源.面, 新.面, 3); }
    const 变了 = JSON.stringify(新) !== JSON.stringify(地形约束);
    地形约束 = 新;
    if (变了) {
      地形版本++;
      地形草稿 = null;
      地形悬停点 = null;
      地形隐藏高度弹窗();
      if (地形模式) { 地形历史重置(); 阶段1失效('约束已变更，请重新预览'); 地形更新顶栏(); 排画地形(); }
    }
  }

  function 地形切换() {
    if (阶段1计算中) return;   // 计算进度窗打开期间不切换模式
    if (!地形可用()) {
      错误提示('H3 网格库没有载入');
      return;
    }
    地形结束所有交互();
    if (!地形模式) {
      面拖拽 = null; 线套索 = null; 选择按下 = null; 拖拽 = null;
      清套索覆盖();
      // 自动地形模式只看灰度底图和约束；普通图层保持原样，只把选中框/上色高亮收起来。
      设选中态(false, false);
      高亮链 = null; 高亮层 = null;
      清面遮罩(false);
      清线遮罩(false);
      地形模式 = true;
      地形工具 = '无';
      地形草稿 = null;
      地形悬停格 = null;
      地形指针 = null;
      地形指针屏 = null;
      地形悬停点 = null;
      地形点拖拽 = null;
      地形高度拖拽 = null;
      地形隐藏高度弹窗();
      地形显示全部网格 = false;
      地形临时提示 = '';
      地形历史重置();
      阶段1失效('');
      舞台.classList.add('地形模式');
      if (顶栏) 顶栏.classList.add('地形模式');
      更新光标();
      地形更新顶栏();
      阶段1更新界面();
      画();
    } else {
      地形模式 = false;
      地形工具 = '无';
      地形草稿 = null;
      地形悬停格 = null;
      地形指针 = null;
      地形指针屏 = null;
      地形悬停点 = null;
      地形擦除 = null;
      地形点拖拽 = null;
      地形高度拖拽 = null;
      地形隐藏高度弹窗();
      地形历史栈 = [];
      地形历史位 = -1;
      地形显示全部网格 = false;
      拖拽 = null;
      地形临时提示 = '';
      if (地形提示计时) { clearTimeout(地形提示计时); 地形提示计时 = 0; }
      if (地形网格计时) { clearTimeout(地形网格计时); 地形网格计时 = 0; 地形网格待键 = ''; }
      if (地形画待) { cancelAnimationFrame(地形画待); 地形画待 = 0; }
      舞台.classList.remove('地形模式');
      if (顶栏) 顶栏.classList.remove('地形模式');
      if (地形上) {
        const [宽, 高] = 尺寸();
        地形上.save();
        地形上.setTransform(dpr, 0, 0, dpr, 0, 0);
        地形上.clearRect(0, 0, 宽, 高);
        地形上.restore();
      }
      if (地形提示) { 地形提示.hidden = true; 地形提示.textContent = ''; 地形提示.title = ''; }
      if (window.地形预览) 地形预览.隐藏();
      if (地形交互上) {
        const [宽, 高] = 尺寸();
        地形交互上.setTransform(dpr, 0, 0, dpr, 0, 0);
        地形交互上.clearRect(0, 0, 宽, 高);
      }
      阶段1失效('');
      阶段1更新界面();
      更新光标();
      画();
    }
  }

  /* ══ 绘制 ══════════════════════════════════════════════ */

  function 球矩阵() { return 四元数转矩阵(球四元数); }

  // 世界经纬 → 相机经纬（球类投影用）
  function 球转(经纬) {
    const M = 球矩阵(), v = K.向量(经纬[0], 经纬[1]);
    return K.经纬([
      M[0][0] * v[0] + M[0][1] * v[1] + M[0][2] * v[2],
      M[1][0] * v[0] + M[1][1] * v[1] + M[1][2] * v[2],
      M[2][0] * v[0] + M[2][1] * v[1] + M[2][2] * v[2],
    ]);
  }

  // 相机经纬 → 世界经纬（反算指针位置用）
  function 反球转(经纬) {
    const M = 球矩阵(), v = K.向量(经纬[0], 经纬[1]);
    return K.经纬([
      M[0][0] * v[0] + M[1][0] * v[1] + M[2][0] * v[2],
      M[0][1] * v[0] + M[1][1] * v[1] + M[2][1] * v[2],
      M[0][2] * v[0] + M[1][2] * v[1] + M[2][2] * v[2],
    ]);
  }

  // 投影前统一过一道：球类先转到相机坐标系
  function 投(经纬) { return 投影项.球 ? 球转(经纬) : 经纬; }

  // 屏幕坐标 → 世界经纬（球类反算回来）
  function 反投(点) {
    const 值 = 投影.invert(点);
    if (!值 || !isFinite(值[0]) || !isFinite(值[1])) return null;
    return 投影项.球 ? 反球转(值) : 值;
  }

  // 把平面点弯成扇形。参照 Blender 的 Simple Deform(Bend)：**水平中线**是不变量——
  // 模型导入时已居中到 y∈[-高/2,+高/2]，所以 y=0 才是中线；中线弧长=原宽，
  // 靠内的上边变短、靠外的下边变长，长宽比不会跑掉。
  // 扫 = 0 原样返回；扫 = 360 时中线卷成一个整圆（极地环形国家就是这种形状）。
  function 弯点(点, 扫, 宽, 高) {
    const x = 点[0], y = 点[1];
    if (Math.abs(扫) < 1e-6) return [x, y];
    const 符号 = 扫 > 0 ? 1 : -1;
    const 度 = Math.abs(扫);
    // 曲率半径按「中线」算：中线扫过 度 所对应的弧长 = 原宽
    let R = 宽 / (度 * D2R);
    // 半径比半个高度还小的时候内侧会翻到圆心另一侧，钳住避免自己打结
    const 下限 = 高 / 2 + 1e-6;
    if (R < 下限) R = 下限;
    const v = y;                    // 模型坐标已居中：y=0 是中线
    const ρ = R - 符号 * v;         // 向上 = 靠圆心 = 半径更小
    // 符号只决定圆心在上还是下、谁内谁外；不能进入水平角，否则负弯曲会把 x 逐点反号，变成镜像。
    const θ = x / R;                // 沿中线量出的张角
    return [ρ * Math.sin(θ), 符号 * R - 符号 * ρ * Math.cos(θ)];
  }

  // 弯点 的反函数：把弯好的坐标还原回模型自身坐标（合并图层时要用）
  function 反弯点(点, 扫, 宽, 高) {
    const x = 点[0], y = 点[1];
    if (Math.abs(扫) < 1e-6) return [x, y];
    const 符号 = 扫 > 0 ? 1 : -1;
    const 度 = Math.abs(扫);
    let R = 宽 / (度 * D2R);
    const 下限 = 高 / 2 + 1e-6;
    if (R < 下限) R = 下限;
    const 心Y = 符号 * R;
    const dy = y - 心Y;
    const ρ = Math.hypot(x, dy);
    const θ = Math.atan2(x, -符号 * dy);
    // 与弯点对应：水平角不带符号，负弯曲不能把模型 x 镜像。
    return [θ * R, 符号 * (R - ρ)];
  }


  // 弯曲使用的「原始框」：橡皮收紧后 元.宽/高 会变成实际包围盒，
  // 但已弯曲的形状必须继续按原框计算，否则擦除会让弧线突然变形。
  function 弯宽高(模) {
    const 元 = (模 && 模.元) || {};
    return [
      Number(元.弯宽) > 0 ? 元.弯宽 : 元.宽,
      Number(元.弯高) > 0 ? 元.弯高 : 元.高,
    ];
  }

  // 把图层局部原点重定到「当前实际显示的包围盒中心」。
  // 不能只平移模型点再改摆位：球面切空间的方向会随中心转动，平移后会差一点。
  // 所以逐点走 旧摆位→经纬→新摆位→模型，点的世界位置严格不变，只换原点。
  function 重定心层(层) {
    if (!层 || !层.模型 || 是图模型(层.模型)) return false;
    const 模 = 层.模型, 摆 = 层.摆位, 元 = 模.元 || {};
    const 扫 = Number(摆.弯曲) || 0;
    const 框 = 弯宽高(模);
    const 框宽 = Number(框[0]), 框高 = Number(框[1]);
    const 旧高 = Number(元.高), 旧角径 = Number(摆.角径);
    if (!(框宽 > 1e-9) || !(框高 > 1e-9)) return false;
    if (!(旧高 > 1e-9) || !(旧角径 > 0)) return false;
    const 旧缩 = 旧角径 / 旧高;
    const 心经 = Number(摆.经度), 心纬 = Number(摆.纬度), 旋 = -Number(摆.旋转) || 0;

    const 弯链们 = [];
    let x0 = Infinity, y0 = Infinity, x1 = -Infinity, y1 = -Infinity;
    const 收 = (q) => {
      if (!q || !isFinite(q[0]) || !isFinite(q[1])) return false;
      if (q[0] < x0) x0 = q[0]; if (q[0] > x1) x1 = q[0];
      if (q[1] < y0) y0 = q[1]; if (q[1] > y1) y1 = q[1];
      return true;
    };
    for (const 链 of 模.环.concat(模.开线)) {
      const 弯 = [];
      for (const p of 链) {
        const q = 弯点([Number(p[0]), Number(p[1])], 扫, 框宽, 框高);
        if (!收(q)) return false;
        弯.push(q);
      }
      弯链们.push({ 链, 弯 });
    }
    const 弯注 = [];
    for (const p of 模.注记) {
      const q = 弯点([Number(p[0]), Number(p[1])], 扫, 框宽, 框高);
      if (!收(q)) return false;
      弯注.push(q);
    }
    const 弯地名 = [];
    for (const 地 of (模.地名 || [])) {
      const p = 地 && 地.点;
      if (!Array.isArray(p)) return false;
      const q = 弯点([Number(p[0]), Number(p[1])], 扫, 框宽, 框高);
      if (!收(q)) return false;
      弯地名.push(q);
    }
    if (!isFinite(x0)) return false;

    // 旧显示的包围盒中心，就是新原点的世界位置。
    const 心 = [(x0 + x1) / 2, (y0 + y1) / 2];
    const 世心 = K.贴球面([心], [心经, 心纬], 旧缩, 旋)[0];
    if (!世心 || !isFinite(世心[0]) || !isFinite(世心[1])) return false;

    const 换 = (q) => {
      const w = K.贴球面([q], [心经, 心纬], 旧缩, 旋)[0];
      if (!w || !isFinite(w[0]) || !isFinite(w[1])) return null;
      const q2 = K.反贴球面(w, 世心, 旧缩, 旋);
      if (!q2 || !isFinite(q2[0]) || !isFinite(q2[1])) return null;
      const p2 = 反弯点(q2, 扫, 框宽, 框高);
      return p2 && isFinite(p2[0]) && isFinite(p2[1]) ? p2 : null;
    };

    const 新链们 = [];
    let nx0 = Infinity, ny0 = Infinity, nx1 = -Infinity, ny1 = -Infinity;
    const 收新 = (p) => {
      if (p[0] < nx0) nx0 = p[0]; if (p[0] > nx1) nx1 = p[0];
      if (p[1] < ny0) ny0 = p[1]; if (p[1] > ny1) ny1 = p[1];
    };
    for (const { 链, 弯 } of 弯链们) {
      const 新 = 弯.map((q) => {
        const p2 = 换(q);
        if (!p2) return null;
        收新(p2);
        return p2;
      });
      if (新.some((p) => !p)) return false;
      新链们.push({ 链, 新 });
    }
    const 新注 = 弯注.map((q) => {
      const p2 = 换(q);
      if (p2) 收新(p2);
      return p2;
    });
    if (新注.some((p) => !p)) return false;
    const 新地名 = 弯地名.map((q) => {
      const p2 = 换(q);
      if (p2) 收新(p2);
      return p2;
    });
    if (新地名.some((p) => !p)) return false;

    const 新宽 = nx1 - nx0, 新高 = ny1 - ny0;
    if (!(新宽 > 1e-9) || !(新高 > 1e-9)) return false;
    const 新角径 = 旧缩 * 新高;
    if (!isFinite(新角径) || 新角径 < 0.01 || 新角径 > 360) return false;

    for (const { 链, 新 } of 新链们) for (let i = 0; i < 链.length; i++) 链[i] = 新[i];
    for (let i = 0; i < 模.注记.length; i++) 模.注记[i] = 新注[i];
    for (let i = 0; i < (模.地名 || []).length; i++) 模.地名[i].点 = 新地名[i];
    标几何脏(模);

    元.宽 = 新宽;
    元.高 = 新高;
    if (Math.abs(扫) < 1e-6) { 元.弯宽 = 新宽; 元.弯高 = 新高; }
    else { 元.弯宽 = 框宽; 元.弯高 = 框高; }
    delete 元.质心;
    摆.经度 = K.规范经度(世心[0]);
    摆.纬度 = Math.max(-90, Math.min(90, 世心[1]));
    摆.角径 = 新角径;
    if (层 === 选中层) { 参数 = 摆; 模型 = 模; }
    return true;
  }

  function 执行待定重定心() {
    重定心计时 = 0;
    // 拖动中、正在放点或橡皮按住：等手势结束，避免把用户正在算的尺寸改掉。
    // 橡皮没有 拖拽 对象；若只看 拖拽，长按擦除时 1 秒后会整层重定心，
    // 正好在用户扫海岸线时卡住。面套索同理：套索可能拖很久，
    // 1 秒计时器若在途中重定心，会整层重投影并重画，造成一次明显卡顿。
    if ((拖拽 && 拖拽.动) || !!面拖拽 || (工具 === '绘制' && 绘制态) || (工具 === '擦除' && 擦按下)) {
      重定心计时 = setTimeout(执行待定重定心, 1000);
      return;
    }
    const ids = [...重定心待];
    重定心待.clear();
    let 改 = false;
    for (const id of ids) {
      const 层 = 图层表.find((x) => x.id === id);
      if (层 && 重定心层(层)) 改 = true;
    }
    if (改) {
      上次重定心 = Date.now();
      同步顶栏();
      画();
      刷诊断();
    }
  }

  // 立即=true 只用于新建面/提交绘制：能立即做就立即做，仍受 1 秒一次限制。
  function 请求重定心(层, 立即 = false) {
    if (!层 || !层.模型 || 是图模型(层.模型)) return false;
    if (立即 && !重定心计时 && Date.now() - 上次重定心 >= 1000) {
      const 改 = 重定心层(层);
      if (改) {
        上次重定心 = Date.now();
        同步顶栏();
        画();
        刷诊断();
      }
      return 改;
    }
    重定心待.add(层.id);
    if (!重定心计时) 重定心计时 = setTimeout(执行待定重定心, 1000);
    return false;
  }

  // 平面（模型自身坐标）→ 屏幕；球类背面返回 null
  function 平面到屏幕(平面点) {
    if (!模型) return null;
    const 缩 = 参数.角径 / Math.max(1e-9, 模型.元.高);
    const 弯 = 弯点(平面点, 参数.弯曲, ...弯宽高(模型));
    const 经纬 = K.贴球面([弯], [参数.经度, 参数.纬度], 缩, -参数.旋转)[0];
    if (投影项.球) {
      const 心经纬 = K.经纬(球心方向());
      if (K.角距(心经纬, 经纬) > 90) return null;
    }
    return 投影(投(经纬));
  }

  // 经纬 → 屏幕（整环屏/切片 的输出已经是经纬度，不能再用 平面到屏幕）
  function 经纬到屏幕(经纬) {
    const p = 投影(投(经纬));
    return p && isFinite(p[0]) && isFinite(p[1]) ? p : null;
  }

  function 球面点(经纬) {
    const 平面 = [经纬[0] * Math.cos(经纬[1] * D2R), 经纬[1]];
    const 缩 = 模型 ? 参数.角径 / Math.max(1e-9, 模型.元.高) : 1;
    return K.贴球面([平面], [参数.经度, 参数.纬度], 缩, -参数.旋转)[0];
  }

  // 批量命中/橡皮用的投影器：把一个图层的 贴球面基向量、缩放、球矩阵
  // 预计算一次，逐点只做一次贴球面 + 一次相机矩阵，不再每个点重建这些常数。
  function 建批次屏投(模, 摆) {
    const 缩 = Math.abs(Number(摆.角径)) / Math.max(1e-9, 模.元.高);
    const 扫 = Number(摆.弯曲) || 0;
    const 框 = 弯宽高(模);
    const 中λ = Number(摆.经度) * D2R, 中φ = Number(摆.纬度) * D2R;
    const 旋 = -Number(摆.旋转) * D2R;
    const cos旋 = Math.cos(旋), sin旋 = Math.sin(旋);
    const 心 = K.向量(摆.经度, 摆.纬度);
    const 北 = [-Math.cos(中λ) * Math.sin(中φ), -Math.sin(中λ) * Math.sin(中φ), Math.cos(中φ)];
    const 东 = [-Math.sin(中λ), Math.cos(中λ), 0];
    const M = 投影项.球 ? 球矩阵() : null;
    return (p) => {
      const 弯 = 扫 ? 弯点(p, 扫, ...框) : p;
      const x = Number(弯[0]), y = Number(弯[1]);
      if (!isFinite(x) || !isFinite(y)) return null;
      const rx = x * cos旋 - y * sin旋;
      const ry = x * sin旋 + y * cos旋;
      const ρ = Math.hypot(rx, ry) * 缩;
      let vx, vy, vz;
      if (ρ === 0) {
        vx = 心[0]; vy = 心[1]; vz = 心[2];
      } else {
        const θ = Math.atan2(rx, ry);
        const c = Math.cos(ρ * D2R), s = Math.sin(ρ * D2R);
        const co = Math.cos(θ), si = Math.sin(θ);
        vx = 心[0] * c + (北[0] * co + 东[0] * si) * s;
        vy = 心[1] * c + (北[1] * co + 东[1] * si) * s;
        vz = 心[2] * c + (北[2] * co + 东[2] * si) * s;
      }
      let λ, φ;
      if (M) {
        const x2 = M[0][0] * vx + M[0][1] * vy + M[0][2] * vz;
        if (x2 < 0) return null;   // 地平线背面，与 平面到屏幕 的角距 >90 等价
        const y2 = M[1][0] * vx + M[1][1] * vy + M[1][2] * vz;
        const z2 = M[2][0] * vx + M[2][1] * vy + M[2][2] * vz;
        λ = Math.atan2(y2, x2) * R2D;
        φ = Math.asin(Math.max(-1, Math.min(1, z2))) * R2D;
      } else {
        λ = Math.atan2(vy, vx) * R2D;
        φ = Math.asin(Math.max(-1, Math.min(1, vz))) * R2D;
      }
      const s = 投影([λ, φ]);
      return s && isFinite(s[0]) && isFinite(s[1]) ? s : null;
    };
  }

  // 经纬网先捕获成屏幕折线：最下层时旧路径直接描到主画布、直显路径交给面 GL
  // 画在面层之下；最上层时统一在主画布最后重描，盖住面、线和地名。
  function 经纬网段() {
    const 网 = d3.geoGraticule().step([15, 15])();
    const 线 = { type: 'MultiLineString', coordinates: 网.coordinates.map((l) => l.map(投)) };
    const 段们 = [];
    let 当 = null;
    const 收 = () => {
      if (当 && 当.length > 1) 段们.push(当);
      当 = null;
    };
    const 捕获 = {
      beginPath() { 收(); },
      moveTo(x, y) { 收(); 当 = [[x, y]]; },
      lineTo(x, y) { if (!当) 当 = []; 当.push([x, y]); },
      closePath() { if (当 && 当.length > 1) 当.闭 = true; 收(); },
      arc() {}, rect() {}, quadraticCurveTo() {}, bezierCurveTo() {},
    };
    d3.geoPath(投影, 捕获)(线);
    收();
    return { 条数: 网.coordinates.length, 段们 };
  }
  function 画经纬网() {
    const 网 = d3.geoGraticule().step([15, 15])();
    const 线 = { type: 'MultiLineString', coordinates: 网.coordinates.map((l) => l.map(投)) };
    const 路 = d3.geoPath(投影, 上);
    上.beginPath(); 路(线); 上.strokeStyle = 配色.线; 上.lineWidth = 0.8; 上.stroke();
    return 网.coordinates.length;
  }
  // 导出用：在指定 d3 投影上画 15° 经纬网。目标上下文可由调用方预先加裁切
  // 仿射变换（选中导出），线宽按目标坐标空间设置。
  function 画导出经纬网(目标, 投影函数, 线宽) {
    const 网 = d3.geoGraticule().step([15, 15])();
    const 线 = { type: 'MultiLineString', coordinates: 网.coordinates.map((l) => l.map(投)) };
    const 路 = d3.geoPath(投影函数, 目标);
    目标.save();
    目标.beginPath();
    路(线);
    目标.globalAlpha = 1;
    目标.strokeStyle = 配色.线;
    目标.lineWidth = 线宽;
    目标.lineJoin = 'round';
    目标.lineCap = 'round';
    目标.stroke();
    目标.restore();
    return 网.coordinates.length;
  }
  // 把已经捕获的经纬网折线重描到 2D 主画布；最上层模式使用，避免重跑 d3。
  function 描经纬网段(目标, 网段) {
    const 段们 = 网段 && 网段.段们;
    if (!目标 || !Array.isArray(段们) || !段们.length) return 0;
    目标.save();
    目标.globalAlpha = 1;
    目标.beginPath();
    for (const 段 of 段们) {
      if (!段 || 段.length < 2) continue;
      目标.moveTo(段[0][0], 段[0][1]);
      for (let i = 1; i < 段.length; i++) 目标.lineTo(段[i][0], 段[i][1]);
      if (段.闭) 目标.closePath();
    }
    目标.strokeStyle = 配色.线;
    目标.lineWidth = 0.8;
    目标.stroke();
    目标.restore();
    return 网段.条数 || 段们.length;
  }

  // 把一条链贴到球面，再按可见性切成若干段（球类要挡住背面）
    function 拆接缝(屏) {
      if (投影项.球 || 屏.length < 2) return [屏];
      // 必须按当前画布尺寸与缩放每次重算：页面刚加载时尺寸可能是 0，
      // 若在顶层只算一次，阈值会恒为 0，普通环会被拆成单点片段而丢掉边。
      const 半周像素 = Math.PI * 基准() * 视图.倍率;
      const 段们 = [];
      let 当 = [屏[0]];
      for (let i = 1; i < 屏.length; i++) {
        if (Math.abs(屏[i][0] - 屏[i - 1][0]) > 半周像素) { 段们.push(当); 当 = [屏[i]]; }
        else 当.push(屏[i]);
      }
      段们.push(当);
      return 段们.filter((x) => x.length > 1);
    }

  function 切片(链) {
    const 缩 = 参数.角径 / Math.max(1e-9, 模型.元.高);
    // 弯曲按模型自身长宽算；等于 0 时是恒等变换
    const 弯链 = Math.abs(参数.弯曲) < 1e-6 ? 链 : 链.map((p) => 弯点(p, 参数.弯曲, ...弯宽高(模型)));
    const 球点 = K.贴球面(弯链, [参数.经度, 参数.纬度], 缩, -参数.旋转);
    if (!投影项.球) return [{ 点: 球点, 完整: true }];
    const 心经纬 = K.经纬(球心方向());
    const 可见 = 球点.map((p) => K.角距(心经纬, p) <= 90);
    if (可见.every((v) => v)) return [{ 点: 球点, 完整: true }];
    if (!可见.some((v) => v)) return [];
    const 段 = [];
    let 当前 = [];
    for (let i = 0; i < 球点.length; i++) {
      if (可见[i]) 当前.push(球点[i]);
      else if (当前.length) { 段.push({ 点: 当前, 完整: false }); 当前 = []; }
    }
    if (当前.length) 段.push({ 点: 当前, 完整: false });
    return 段;
  }

  // 长直边在球面/曲面上会被投影成弧线，只按端点连线会脱离底图。
  // 按当前角径折算角度，每 0.25° 插一个点；短边不插点。
  function 加密链(链, 闭合, 记原点 = false) {
    if (!Array.isArray(链) || 链.length < 2) return 链 || [];
    const 缩 = Math.abs(参数.角径) / Math.max(1e-9, 模型.元.高);
    const 每段 = 0.25;
    const 出 = [链[0].slice()];
    const 原点位 = 记原点 ? [0] : null;
    const 加段 = (a, b, 含尾) => {
      const 角 = Math.hypot(b[0] - a[0], b[1] - a[1]) * 缩;
      const k = Math.min(512, Math.max(1, Math.ceil(角 / 每段)));
      const 止 = 含尾 ? k : k - 1;
      for (let j = 1; j <= 止; j++) 出.push([a[0] + (b[0] - a[0]) * j / k, a[1] + (b[1] - a[1]) * j / k]);
      if (含尾 && 原点位) 原点位.push(出.length - 1);   // 段末就是原始点 b
    };
    for (let i = 1; i < 链.length; i++) 加段(链[i - 1], 链[i], true);
    if (闭合 && Math.hypot(链[0][0] - 链[链.length - 1][0], 链[0][1] - 链[链.length - 1][1]) > 1e-9) {
      加段(链[链.length - 1], 链[0], false);
    }
    if (原点位) 出.原点位 = 原点位;
    return 出;
  }

  // GPU 矢量线：把每层加密后的折线缓存成「单位球向量 + 颜色」，
  // 视角旋转/缩放只改着色器 uniform，不重新做 Canvas2D 描边。
  const 线缓存 = new WeakMap();
  // 平面屏幕片缓存：键是链数组，值是 { 项, 签, 屏, 片们, 完整 }。
  // 平面/球面共用 `线数据` 的球面加密结果，只缓存最后一段 d3 投影。
  let 平面屏缓存 = new WeakMap();
  // 经纬度环缓存：只读几何，键是链数组；用于判断平面填色是否跨 180° 或含极点。
  // 不写回模型，不改变面组索引；几何/摆位变化时按签名失效。
  const 经纬环缓存 = new WeakMap();
  // 平面问题面组的 d3 球面裁剪路径缓存：每个层一个 {签, 组:Map<组号, Path2D>}。
  // 正常面组仍走取平面链屏的快速路径，不使用这张缓存。
  const 面球路径缓存 = new WeakMap();
  // 选中层导出时，投影被换成普通函数（没有 d3 stream）；改用准备阶段保存的
  // 基础投影生成路径，再用仿射变换映射到选中对象的导出坐标。
  let 球面导出基 = null;
  let 球面导出变换 = null;
  let 球面导出签 = '';
  // d3 平面投影的 scale 是线性的、translate 只是平移：
  //   screen = raw(scale=1) * 当前比例 + 当前平移
  // 因此每链只算一次 raw，平移/缩放时复用，不再逐点走 projection 的三角函数。
  let 平面原缓存 = new WeakMap();
  let 平面原投影 = null;
  let 平面原投影名 = '';
  let 平面比例 = 1;
  let 平面平移 = [0, 0];
  // 命中用的球面单位向量（每链一个 Float32Array）。与线数据分离，颜色/明度变化
  // 不必让命中缓存失效；指针在形状上时直接做矩阵变换，不再重复加密/贴球面/投影。
  const 命中缓存 = new WeakMap();
  function 命中键(模, 摆) {
    return [
      取模型信息(模).编号, 取几何版本(模),
      摆.经度, 摆.纬度, 摆.角径, 摆.旋转, 摆.弯曲,
      模.元.宽, 模.元.高, 模.元.弯宽, 模.元.弯高,
    ];
  }

  function 色数组(色) {
    if (typeof 色 !== 'string') return [0, 0, 0];
    if (色[0] === '#') {
      return [parseInt(色.slice(1, 3), 16) / 255, parseInt(色.slice(3, 5), 16) / 255, parseInt(色.slice(5, 7), 16) / 255];
    }
    const 数 = 色.replace(/[^0-9.,\s]/g, '').split(',');
    return [(+数[0] || 0) / 255, (+数[1] || 0) / 255, (+数[2] || 0) / 255];
  }

  function 线签(层) {
    const 模 = 层.模型, 摆 = 层.摆位 || {};
    let h = 0;
    const 混 = (v) => { h = (h * 31 + Math.round((+v || 0) * 1000)) | 0; };
    const 串 = (s) => { for (let i = 0; i < (s || '').length; i++) h = (h * 31 + s.charCodeAt(i)) | 0; };
    混(摆.经度); 混(摆.纬度); 混(摆.角径); 混(摆.旋转); 混(摆.弯曲);
    混(模.元.宽); 混(模.元.高); 混(层.明度);
    串(配色.墨);
    for (const 类 of ['环', '开线']) {
      const 组 = 模[类] || [];
      混(组.length);
      for (let i = 0; i < 组.length; i++) {
        const 链 = 组[i];
        混(链.length);
        for (const p of 链) { 混(p[0]); 混(p[1]); }
        const 色 = 模.级色 && 模.级色[类] && 模.级色[类][i];
        if (色) 串(色);
      }
    }
    return h;
  }

  // 级色只在链级别变化；按链数算指纹，不扫点。颜色提交漏标也不会让线停旧色。
  function 级色签(模) {
    let h = 5381;
    const 串 = (s) => { for (let i = 0; i < (s || '').length; i++) h = ((h * 33) ^ s.charCodeAt(i)) | 0; };
    const 表 = 模.级色 || {};
    for (const 类 of ['环', '开线']) {
      const 色们 = 表[类] || [];
      h = ((h * 33) ^ 色们.length) | 0;
      for (const c of 色们) 串(c);
    }
    return h | 0;
  }

  // 链级线缓存：擦除只改动少数链，不能每次都把整层 4 万点重新加密/贴球面。
  // 几何签名只做整数运算；样式键相同且签名未变的链直接复用段数据。
  function 链签(链, 闭合) {
    let h = 2166136261 ^ ((链.length | 0) * 2 + (闭合 ? 1 : 0));
    for (let i = 0; i < 链.length; i++) {
      const p = 链[i];
      if (!p) { h = Math.imul(h ^ 0x9e3779b9, 16777619); continue; }
      h = Math.imul(h ^ (Math.round(Number(p[0]) * 1e7) | 0), 16777619);
      h = Math.imul(h ^ (Math.round(Number(p[1]) * 1e7) | 0), 16777619);
    }
    return (h >>> 0) + ':' + 链.length;
  }

  function 线数据(层) {
    const 模 = 层.模型, 摆 = 层.摆位;
    const t签 = performance.now();
    // 样式键不包含几何版本：擦掉一个点后版本会变，但其余链的几何完全没变。
    // 收紧模型尺寸会同时按比例改 角径/元高，屏幕缩放 缩=角径/高 不变；
    // 弯曲为 0 时 元宽高 不参与几何，因此用归一化后的 缩/弯框，
    // 让松手收紧不再把整层线数据判为失效。
    const 缩 = Math.abs(Number(摆.角径)) / Math.max(1e-9, 模.元.高);
    const 曲 = Number(摆.弯曲) || 0;
    const 样式键 = [
      摆.经度, 摆.纬度, 缩, 摆.旋转, 曲,
      Math.abs(曲) > 1e-6 ? 模.元.弯宽 : 0,
      Math.abs(曲) > 1e-6 ? 模.元.弯高 : 0,
      层.明度, 配色.墨, 级色签(模),
    ].join('|');
    const 键 = [取模型信息(模).编号, 取几何版本(模), 样式键];
    const 旧 = 线缓存.get(模);
    if (旧 && 旧.键.length === 键.length && 旧.键.every((v, i) => v === 键[i])) {
      性能计.签 += performance.now() - t签;
      return 旧;
    }
    性能计.签 += performance.now() - t签;

    const t建 = performance.now();
    const 链缓存旧 = 旧 && 旧.样式键 === 样式键 && 旧.链缓存 ? 旧.链缓存 : null;
    // 按链数组本身而不是下标复用：擦除会把环拆成开线并从表里 splice，后面所有链的
    // 下标都会前移；按下标比较会让大量没改动的链被误判成新链，整层重贴球面。
    const 链映射旧 = 链缓存旧 && 链缓存旧.映射 ? 链缓存旧.映射 : null;
    const 链缓存 = { 环: [], 开线: [], 映射: new WeakMap() };
    let 新建链 = 0;
    const 建链 = (链, 闭合, 色) => {
      if (!Array.isArray(链) || 链.length < (闭合 ? 3 : 2)) {
        return { 签: '', 段: new Float32Array(0), 原球: new Float32Array(0), 球点: new Float32Array(0), 经纬点: new Float32Array(0), 框: null };
      }
      const 密 = 加密链(链, 闭合, true);
      const 原点位 = 密.原点位 || [];
      const 原球 = new Float32Array(链.length * 3);
      let 原序 = 0;
      let 前 = null, 首 = null;
      const rgb = 色数组(色);
      const 出 = [];
      const 球点 = [];
      const 经纬点 = [];
      for (let k = 0; k < 密.length; k++) {
        const 平面 = 密[k];
        const 弯 = 弯点(平面, 摆.弯曲, ...弯宽高(模));
        const 经纬 = K.贴球面([弯], [摆.经度, 摆.纬度], 缩, -摆.旋转)[0];
        const v = K.向量(经纬[0], 经纬[1]);
        球点.push(v[0], v[1], v[2]);
        // 平面 d3 投影只需要经纬度；与球点一起缓存，避免每次平移/缩放重新反解。
        经纬点.push(经纬[0], 经纬[1]);
        if (原序 < 原点位.length && k === 原点位[原序]) {
          原球[原序 * 3] = v[0]; 原球[原序 * 3 + 1] = v[1]; 原球[原序 * 3 + 2] = v[2];
          原序++;
        }
        if (!首) 首 = v;
        if (前) 出.push(前[0], 前[1], 前[2], v[0], v[1], v[2], rgb[0], rgb[1], rgb[2]);
        前 = v;
      }
      if (闭合 && 前 && 首) {
        if (Math.hypot(前[0] - 首[0], 前[1] - 首[1], 前[2] - 首[2]) > 1e-9) {
          出.push(前[0], 前[1], 前[2], 首[0], 首[1], 首[2], rgb[0], rgb[1], rgb[2]);
        }
      }
      let 框 = null;
      for (const p of 链) {
        if (!Array.isArray(p) || !isFinite(p[0]) || !isFinite(p[1])) continue;
        if (!框) 框 = [p[0], p[1], p[0], p[1]];
        else {
          if (p[0] < 框[0]) 框[0] = p[0];
          if (p[1] < 框[1]) 框[1] = p[1];
          if (p[0] > 框[2]) 框[2] = p[0];
          if (p[1] > 框[3]) 框[3] = p[1];
        }
      }
      return { 签: 链签(链, 闭合), 段: new Float32Array(出), 原球, 球点: new Float32Array(球点), 经纬点: new Float32Array(经纬点), 框 };
    };

    const 收集 = (类, 链, 闭合, 色) => {
      const 表 = 链缓存[类];
      const 旧表 = 链缓存旧 && 链缓存旧[类] ? 链缓存旧[类] : null;
      const 号 = 表.length;
      const 签 = 链签(链, 闭合);
      const 色键 = String(色 || '');
      // 优先按数组身份找旧缓存；旧格式没有映射时再退回下标。
      const 旧项 = (链映射旧 && 链映射旧.get(链)) || (旧表 && 旧表[号]);
      const 可复用 = !!(旧项 && 旧项.签 === 签 && 旧项.色键 === 色键);
      let 项;
      if (可复用) 项 = 旧项;
      else {
        项 = 建链(链, 闭合, 色);
        项.色键 = 色键;
        新建链++;
      }
      if (!项.签) 项.签 = 签;
      表.push(项);
      链缓存.映射.set(链, 项);
    };

    for (let i = 0; i < 模.环.length; i++) 收集('环', 模.环[i], true, (模.级色 && 模.级色.环 && 模.级色.环[i]) || 配色.墨);
    for (let i = 0; i < 模.开线.length; i++) 收集('开线', 模.开线[i], false, (模.级色 && 模.级色.开线 && 模.级色.开线[i]) || 配色.墨);

    // 只是元数据/收紧变化、所有链签名都复用时，段数组和缓冲完全没变，
    // 不需要重新分配 10MB 级 Float32Array，也不需要触发设层上传。
    const 链数相同 = !!(旧 && 旧.链缓存
      && 旧.链缓存.环.length === 链缓存.环.length
      && 旧.链缓存.开线.length === 链缓存.开线.length);
    if (!新建链 && 链数相同 && 旧.数据) {
      // 复用旧数据时也把新的身份映射挂回旧缓存，供下一次擦除继续按链复用。
      if (链缓存旧) 链缓存旧.映射 = 链缓存.映射;
      旧.键 = 键;
      旧.样式键 = 样式键;
      旧.命中键 = 命中键(模, 摆).join('|');
      线缓存.set(模, 旧);
      性能计.线建 += performance.now() - t建;
      return 旧;
    }

    const 段们 = 链缓存.环.concat(链缓存.开线);
    let 总段 = 0;
    for (const 项 of 段们) 总段 += 项.段.length / 9;
    const 数据 = new Float32Array(总段 * 9);
    const 链段们 = [];
    const 原球们 = [];
    const 命中链们 = [];
    let 起 = 0;
    for (let i = 0; i < 段们.length; i++) {
      const 项 = 段们[i];
      const 数 = 项.段.length / 9;
      数据.set(项.段, 起 * 9);
      链段们.push({ 起, 数, 框: 项.框 });
      原球们.push(项.原球);
      命中链们.push({ 点: 项.球点, 闭合: i < 链缓存.环.length });
      起 += 数;
    }
    const 项 = { 键, 样式键, 链缓存, 数据, 原球们, 链段们, 命中键: 命中键(模, 摆).join('|') };
    线缓存.set(模, 项);
    命中缓存.set(模, { 键: 命中键(模, 摆), 链们: 命中链们 });
    性能计.线建 += performance.now() - t建;
    return 项;
  }

  function 平面视图签() {
    return [
      投影项.名, 视图.经度, 视图.纬度, 视图.倍率, 视图.转角 || 0,
      画布.width, 画布.height, dpr, 投影代,
      // 视图字段之外再记下最终投影变换；切换投影/尺寸后即使字段相同，
      // 也不会复用按旧比例缓存的平面屏幕几何。
      平面比例, 平面平移[0], 平面平移[1],
    ].join('|');
  }

  function 取平面原投影() {
    if (投影项.球) return null;
    if (!平面原投影 || 平面原投影名 !== 投影项.名) {
      平面原投影 = 投影项.造().scale(1).translate([0, 0]);
      平面原投影名 = 投影项.名;
    }
    return 平面原投影;
  }

  // 平面 d3 投影在 scale=1、translate=0 时的原始点。scale 与 translate 的
  // 可分离性已在五种平面投影上逐点验证；这里只依赖几何项与投影名，不含视图。
  function 取平面链原(链, 项) {
    if (!项) return null;
    const 名 = 投影项.名;
    const 旧 = 平面原缓存.get(链);
    if (旧 && 旧.项 === 项 && 旧.名 === 名) {
      性能计.原中++;
      return 旧.点;
    }
    const 原投影 = 取平面原投影();
    if (!原投影) return null;
    性能计.原未++;
    const 经纬点 = 项.经纬点;
    const 球 = 项.球点;
    const 出 = [];
    const 经纬 = [0, 0];
    if (经纬点 && 经纬点.length >= 4) {
      for (let i = 0; i + 1 < 经纬点.length; i += 2) {
        经纬[0] = 经纬点[i]; 经纬[1] = 经纬点[i + 1];
        const p = 原投影(经纬);
        if (!p || !isFinite(p[0]) || !isFinite(p[1])) return null;
        出.push(p[0], p[1]);
      }
    } else if (球 && 球.length) {
      for (let i = 0; i + 2 < 球.length; i += 3) {
        const 经纬度 = K.经纬([球[i], 球[i + 1], 球[i + 2]]);
        经纬[0] = 经纬度[0]; 经纬[1] = 经纬度[1];
        const p = 原投影(经纬);
        if (!p || !isFinite(p[0]) || !isFinite(p[1])) return null;
        出.push(p[0], p[1]);
      }
    } else {
      return null;
    }
    if (出.length < 4) return null;
    const 记录 = { 项, 名, 点: new Float64Array(出) };
    平面原缓存.set(链, 记录);
    return 记录.点;
  }

  // 屏幕空间 Douglas-Peucker：只删在当前缩放下亚像素的拐点，原始几何不动。
  // 闭合环若被抽到不足 3 点，退回原片，保证极小的岛屿仍有面积。
  function 简化屏片(片, 闭合, 容差) {
    const n = 片.length;
    if (容差 <= 0 || n <= 2) return 片;
    const 保 = new Uint8Array(n);
    保[0] = 1; 保[n - 1] = 1;
    const 容差2 = 容差 * 容差;
    const 栈 = [[0, n - 1]];
    while (栈.length) {
      const [a, b] = 栈.pop();
      if (b <= a + 1) continue;
      const x1 = 片[a][0], y1 = 片[a][1], x2 = 片[b][0], y2 = 片[b][1];
      const dx = x2 - x1, dy = y2 - y1;
      const dd = dx * dx + dy * dy;
      let 最远 = -1, 最远号 = -1;
      for (let i = a + 1; i < b; i++) {
        const x = 片[i][0] - x1, y = 片[i][1] - y1;
        let d2;
        if (dd < 1e-12) d2 = x * x + y * y;
        else {
          let t = (x * dx + y * dy) / dd;
          t = t < 0 ? 0 : (t > 1 ? 1 : t);
          const px = x - t * dx, py = y - t * dy;
          d2 = px * px + py * py;
        }
        if (d2 > 最远) { 最远 = d2; 最远号 = i; }
      }
      if (最远 > 容差2) { 保[最远号] = 1; 栈.push([a, 最远号], [最远号, b]); }
    }
    const 出 = [];
    for (let i = 0; i < n; i++) if (保[i]) 出.push(片[i]);
    if (闭合 && 出.length < 3) return 片;
    return 出;
  }

  // 平面只复用 `线数据` 已经加密/贴球面的球点，补最后一段 d3 投影。
  // `项` 是 `线数据.链缓存` 的项，几何或摆位变化会换项，缓存自然失效。
  function 取平面链屏(链, 项, 闭合, 签) {
    if (!项 || !项.球点 || !项.球点.length) return null;
    const 闭 = !!闭合;
    const 旧 = 平面屏缓存.get(链);
    if (!禁用平面屏缓存 && 旧 && 旧.项 === 项 && 旧.签 === 签 && 旧.闭 === 闭) {
      性能计.平中++;
      return 旧;
    }
    性能计.平未++;
    const t投 = performance.now();
    try {
      const 原点 = 取平面链原(链, 项);
      if (!原点) return null;
      const 数 = 原点.length / 2;
      if (数 < 2) return null;
      const 屏 = new Array(数);
      const 比 = 平面比例, 移x = 平面平移[0], 移y = 平面平移[1];
      for (let i = 0, k = 0; i < 原点.length; i += 2, k++) {
        const x = 原点[i] * 比 + 移x, y = 原点[i + 1] * 比 + 移y;
        if (!isFinite(x) || !isFinite(y)) return null;
        屏[k] = [x, y];
      }
      性能计.平点 += 数;
      const 片们 = 拆接缝(屏);
      if (!片们.length) return null;
      const 完整 = 闭 && 片们.length === 1;
      let 描片们 = 片们;
      if (平面简化像素 > 0 && 视图.倍率 < 平面简化止倍) {
        描片们 = 片们.map((片) => 简化屏片(片, 完整, 平面简化像素));
      }
      for (const 片 of 描片们) 性能计.平简 += 片.length;
      const 记录 = {
        项, 签, 全屏: 屏, 片们, 描片们, 闭, 完整,
      };
      if (!禁用平面屏缓存) 平面屏缓存.set(链, 记录);
      return 记录;
    } finally {
      性能计.平投 += performance.now() - t投;
    }
  }

  // 经纬度环缓存（只读）：
  // 平面填色需要知道环是否跨 180°、是否含极点；这两个判断与屏幕倍率无关，
  // 但依赖层摆位/弯曲。这里只记录结果，不修改模型、面组或屏幕缓存。
  function 经纬环签(层) {
    const 模 = 层.模型, 摆 = 层.摆位 || {};
    const 缩 = Math.abs(Number(摆.角径)) / Math.max(1e-9, 模.元.高);
    const 曲 = Number(摆.弯曲) || 0;
    return [
      取模型信息(模).编号, 取几何版本(模),
      摆.经度, 摆.纬度, 缩, 摆.旋转, 曲,
      Math.abs(曲) > 1e-6 ? 模.元.弯宽 : 0,
      Math.abs(曲) > 1e-6 ? 模.元.弯高 : 0,
    ].join('|');
  }

  function 取环经纬点(层, 链, 闭合 = true) {
    if (!层 || !层.模型 || !层.摆位 || !链) return null;
    const 旧模 = 模型, 旧参 = 参数;
    模型 = 层.模型;
    参数 = 层.摆位;
    try {
      const 线 = 线数据(层);
      const 项 = 线 && 线.链缓存 && 线.链缓存.映射 && 线.链缓存.映射.get(链);
      if (项 && 项.经纬点 && 项.经纬点.length >= 6) return 项.经纬点;
      // 遮罩/套索里的环可能是复制出来的数组，不是模型.环的身份；
      // 线数据映射查不到时，按同一套 加密链→弯点→贴球面 现场生成。
      const 模 = 层.模型, 摆 = 层.摆位;
      const 缩 = Math.abs(Number(摆.角径)) / Math.max(1e-9, 模.元.高);
      const 曲 = Number(摆.弯曲) || 0;
      const 密 = 加密链(链, !!闭合);
      const 出 = new Float32Array(密.length * 2);
      let k = 0;
      for (const p of 密) {
        const 弯 = 弯点(p, 曲, ...弯宽高(模));
        const 经纬 = K.贴球面([弯], [摆.经度, 摆.纬度], 缩, -摆.旋转)[0];
        出[k++] = 经纬[0];
        出[k++] = 经纬[1];
      }
      return 出.length >= 6 ? 出 : null;
    } catch (错) {
      return null;
    } finally {
      模型 = 旧模;
      参数 = 旧参;
    }
  }

  function 取环经纬数组(信息) {
    if (!信息) return null;
    if (信息.经纬) return 信息.经纬;
    const 点 = 信息.经纬点, n = 信息.点数;
    if (!点 || n < 3) return null;
    const 环 = new Array(n);
    for (let i = 0; i < n; i++) {
      const x = 点[i * 2], y = 点[i * 2 + 1];
      if (!isFinite(x) || !isFinite(y)) return null;
      环[i] = [x, y];
    }
    信息.经纬 = 环;
    return 环;
  }

  // 纯经纬环判定：跨 180°、球面面积、绕向修正后的含极点情况。
  // 输入可带重复首点；输出不修改输入。
  function 判定经纬环(环) {
    if (!Array.isArray(环) || 环.length < 3) return null;
    let 跨 = false;
    for (let i = 0; i < 环.length; i++) {
      const j = (i + 1) % 环.length;
      if (Math.abs(环[j][0] - 环[i][0]) > 180) { 跨 = true; break; }
    }
    const 判 = { 跨, 面积: 0, 小面积: 0, 含北: false, 含南: false, 绕: 环 };
    if (!跨) return 判;
    const 闭 = 闭合经纬环(环);
    if (!闭) return 判;
    const 原 = d3.geoArea({ type: 'Polygon', coordinates: [闭] });
    if (!isFinite(原) || 原 <= 0) return 判;
    const 绕 = 原 > 2 * Math.PI ? 环.slice().reverse() : 环;
    const 绕闭 = 闭合经纬环(绕);
    判.面积 = 原;
    判.小面积 = Math.min(原, 4 * Math.PI - 原);
    判.绕 = 绕;
    if (绕闭) {
      判.含北 = d3.geoContains({ type: 'Polygon', coordinates: [绕闭] }, [0, 90]);
      判.含南 = d3.geoContains({ type: 'Polygon', coordinates: [绕闭] }, [0, -90]);
    }
    return 判;
  }

  // 外环按“小面积”绕向，洞取补集；与现有球面面积/GeoJSON 约定一致。
  function 修经纬绕向(环, 洞 = false) {
    if (!Array.isArray(环) || 环.length < 3) return 环;
    let 闭 = 环;
    const a = 环[0], b = 环[环.length - 1];
    if (Math.abs(a[0] - b[0]) > 1e-9 || Math.abs(a[1] - b[1]) > 1e-9) 闭 = 环.concat([[a[0], a[1]]]);
    const 原 = d3.geoArea({ type: 'Polygon', coordinates: [闭] });
    if (!isFinite(原) || 原 <= 0) return 环;
    const 需反 = 洞 ? (原 < 2 * Math.PI) : (原 > 2 * Math.PI);
    return 需反 ? 环.slice().reverse() : 环;
  }

  function 取环经纬信息(层, 链, 闭合 = true) {
    if (!闭合 || !Array.isArray(链) || 链.length < 3) return null;
    const 签 = 经纬环签(层);
    const 旧 = 经纬环缓存.get(链);
    if (旧 && 旧.签 === 签) return 旧;
    const 点 = 取环经纬点(层, 链, 闭合);
    if (!点) return null;
    let 点数 = Math.floor(点.length / 2);
    if (点数 < 3) return null;
    for (let i = 0; i < 点数; i++) {
      if (!isFinite(点[i * 2]) || !isFinite(点[i * 2 + 1])) return null;
    }
    // 线数据的闭合边不重复首点；若上游给了重复首点，去掉末尾这个。
    if (点数 >= 2) {
      const dx = 点[0] - 点[(点数 - 1) * 2];
      const dy = 点[1] - 点[(点数 - 1) * 2 + 1];
      if (Math.abs(dx) < 1e-9 && Math.abs(dy) < 1e-9) 点数--;
    }
    if (点数 < 3) return null;
    let 跨 = false;
    for (let i = 0; i < 点数; i++) {
      const j = (i + 1) % 点数;
      if (Math.abs(点[j * 2] - 点[i * 2]) > 180) { 跨 = true; break; }
    }
    const 记录 = {
      签, 经纬点: 点, 点数, 跨,
      含北: false, 含南: false, 面积: 0, 小面积: 0,
      经纬: null, 绕: null,
    };
    if (跨) {
      const 环 = new Array(点数);
      for (let i = 0; i < 点数; i++) 环[i] = [点[i * 2], 点[i * 2 + 1]];
      const 判 = 判定经纬环(环);
      if (判) {
        记录.面积 = 判.面积;
        记录.小面积 = 判.小面积;
        记录.含北 = 判.含北;
        记录.含南 = 判.含南;
        记录.经纬 = 环;
        记录.绕 = 判.绕;
      }
    }
    经纬环缓存.set(链, 记录);
    return 记录;
  }

  function 面组需要球面填色(层, 模, 组) {
    if (!组) return true;
    const 环号 = [组.外].concat(组.洞 || []);
    for (const i of 环号) {
      const 信息 = 取环经纬信息(层, 模.环[i], true);
      if (!信息) continue; // 退化/无经纬环交给原路径，不误送 d3
      if (信息.跨 || 信息.含北 || 信息.含南) return true;
    }
    return false;
  }

  function 面组经纬诊断(层, 模) {
    const 组们 = 取面组(模);
    let 环数 = 0, 跨 = 0, 含北 = 0, 含南 = 0, 无经纬 = 0, 问题 = 0;
    const 组 = [];
    for (let gi = 0; gi < 组们.length; gi++) {
      const g = 组们[gi];
      let 组问题 = false, 组无经纬 = false;
      for (const i of [g.外].concat(g.洞 || [])) {
        const 信息 = 取环经纬信息(层, 模.环[i], true);
        环数++;
        if (!信息) { 无经纬++; 组无经纬 = true; continue; }
        if (信息.跨) { 跨++; 组问题 = true; }
        if (信息.含北) { 含北++; 组问题 = true; }
        if (信息.含南) { 含南++; 组问题 = true; }
      }
      if (组问题) 问题++;
      组.push({ 组: gi, 外: g.外, 洞: (g.洞 || []).slice(), 问题: 组问题, 无经纬: 组无经纬 });
    }
    return { 环数, 跨接缝: 跨, 含北, 含南, 无经纬, 面组: 组们.length, 问题面组: 问题, 组 };
  }

  // 图片层 GPU：网格顶点是单位球向量 + uv，与线层共用同一套相机矩阵/缩放。
  const 图片网格签 = new Map();
  function 图片签(层) {
    const 模 = 层.模型, 摆 = 层.摆位 || {}, 图 = 模.图;
    return [摆.经度, 摆.纬度, 摆.角径, 摆.旋转, 摆.弯曲, 模.元.宽, 模.元.高,
      图 && (图.naturalWidth || 图.width), 图 && (图.naturalHeight || 图.height)].join('|');
  }
  function 备图片GPU(层) {
    if (!投影项.球 || 禁用GPU底图 || !window.图片 || !window.图片.可用) return false;
    const 模 = 层.模型, 摆 = 层.摆位, 图 = 模.图;
    if (!图) return false;
    const 宽 = 模.元.宽, 高 = 模.元.高;
    if (!(宽 > 0) || !(高 > 0)) return false;
    const 签 = 图片签(层);
    if (图片网格签.get(层.id) !== 签) {
      const 缩 = Math.abs(Number(摆.角径)) / Math.max(1e-9, 高);
      const 列 = Math.max(2, Math.min(128, Math.ceil(宽 * 缩 / 2)));
      const 行 = Math.max(2, Math.min(128, Math.ceil(高 * 缩 / 2)));
      const 顶点 = [], 索引 = [];
      for (let j = 0; j <= 行; j++) {
        for (let i = 0; i <= 列; i++) {
          const 弯 = 弯点([-宽 / 2 + 宽 * i / 列, -高 / 2 + 高 * j / 行], 摆.弯曲, 宽, 高);
          const 经纬 = K.贴球面([弯], [摆.经度, 摆.纬度], 缩, -摆.旋转)[0];
          const v = K.向量(经纬[0], 经纬[1]);
          顶点.push(v[0], v[1], v[2], i / 列, j / 行);
        }
      }
      for (let j = 0; j < 行; j++) {
        for (let i = 0; i < 列; i++) {
          const a = j * (列 + 1) + i, b = a + 1, c = a + 列 + 1, d = c + 1;
          索引.push(a, b, c, b, d, c);
        }
      }
      window.图片.设网格(层.id, new Float32Array(顶点), new Uint32Array(索引));
      图片网格签.set(层.id, 签);
    }
    return window.图片.设图(层.id, 图);
  }


  // GPU 面填充：每个面组（外环 + 洞）单独用模板缓冲做奇偶填充。
  // 顶点是单位球向量；加密/摆位只在几何或面组变化时重算。
  const 面缓存 = new WeakMap();
  function 面签(层) {
    const 模 = 层.模型, 摆 = 层.摆位, 信息 = 取模型信息(模);
    let 组签 = '';
    const 组 = 模.面组 || [];
    if (组.length) {
      for (const g of 组) 组签 += g.外 + ':' + (g.洞 || []).join(',') + ';';
    } else {
      组签 = 'all:' + 模.环.length;
    }
    // 只含影响面顶点/三角化的字段；颜色/明度由 面.画 单独传，不能触发全量重切。
    return [
      信息.编号, 信息.版本,
      摆.经度, 摆.纬度, 摆.角径, 摆.旋转, 摆.弯曲,
      模.元.宽, 模.元.高, 模.元.弯宽, 模.元.弯高,
      模.环.length, 组签,
    ].join('|');
  }
  // 凹环不能用三角扇：扇形会生成重叠三角形，GPU 模板 XOR 会把重叠区抹掉。
  // 这里在模型坐标上做耳切，得到互不重叠的三角形，再逐个贴球面/裁剪。
  function 叉2(a, b, c) {
    return (b[0] - a[0]) * (c[1] - a[1]) - (b[1] - a[1]) * (c[0] - a[0]);
  }
  function 点在三角内(p, a, b, c) {
    const d1 = 叉2(a, b, p), d2 = 叉2(b, c, p), d3 = 叉2(c, a, p);
    const 负 = d1 < -1e-12 || d2 < -1e-12 || d3 < -1e-12;
    const 正 = d1 > 1e-12 || d2 > 1e-12 || d3 > 1e-12;
    return !(负 && 正);
  }
  function 耳切三角(点) {
    const n = 点.length;
    if (n < 3) return { 三角: [], 成功: false };
    let 面积 = 0;
    for (let i = 0; i < n; i++) {
      const a = 点[i], b = 点[(i + 1) % n];
      面积 += a[0] * b[1] - b[0] * a[1];
    }
    if (Math.abs(面积) < 1e-15) return { 三角: [], 成功: false };
    const 符 = 面积 > 0 ? 1 : -1;
    const 号 = Array.from({ length: n }, (_, i) => i);
    const 三角 = [];
    let 护 = 0;
    while (号.length > 3 && 护++ < n * n) {
      let 切 = -1, 共线 = -1;
      for (let k = 0; k < 号.length; k++) {
        const i0 = 号[(k + 号.length - 1) % 号.length], i1 = 号[k], i2 = 号[(k + 1) % 号.length];
        const a = 点[i0], b = 点[i1], c = 点[i2];
        const 叉 = 叉2(a, b, c) * 符;
        if (Math.abs(叉) <= 1e-12) { if (共线 < 0) 共线 = k; continue; }
        if (叉 < 0) continue;
        let 被包 = false;
        for (const j of 号) {
          if (j === i0 || j === i1 || j === i2) continue;
          if (点在三角内(点[j], a, b, c)) { 被包 = true; break; }
        }
        if (!被包) { 切 = k; break; }
      }
      if (切 < 0) {
        // 只有共线尖角时先削掉，避免整个环退化成扇形。
        if (共线 >= 0) { 号.splice(共线, 1); continue; }
        break;
      }
      const i0 = 号[(切 + 号.length - 1) % 号.length], i1 = 号[切], i2 = 号[(切 + 1) % 号.length];
      三角.push([i0, i1, i2]);
      号.splice(切, 1);
    }
    if (号.length === 3) 三角.push([号[0], 号[1], 号[2]]);
    // 共线点会被上面主动剔除，所以合法三角数可能小于 n-2。
    // 只要最后收敛到 3 个点，就说明整环已经切完；旧条件会误判成功结果为失败，
    // 退回三角扇，凹岸就会被长直边“连起来”。
    return { 三角, 成功: 号.length === 3 && 三角.length > 0 };
  }
  function 面数据(层) {
    const 模 = 层.模型, 摆 = 层.摆位;
    const 签 = 面签(层);
    const 旧 = 面缓存.get(模);
    if (旧 && 旧.签 === 签) return 旧;
    const 缩 = Math.abs(Number(摆.角径)) / Math.max(1e-9, 模.元.高);
    const 顶点 = [], 组们 = [], 组框们 = [];
    let 三角都成功 = true;
    // 线上嵌入版不采集调试面切记录；本地预览也封顶，避免长时间拖动面层时无限增长。
    const 面切开 = document.documentElement.dataset.嵌站 !== '1';
    if (面切开 && !window.__面切) window.__面切 = { 成功: 0, 失败: 0, 环们: [] };
    const 加环 = (号) => {
      const 链 = 模.环[号];
      if (!Array.isArray(链) || 链.length < 3) return;
      const 密 = 加密链(链, true);
      const 球 = [], 折 = [];
      for (const 平面 of 密) {
        const 弯 = 弯点(平面, 摆.弯曲, ...弯宽高(模));
        const 经纬 = K.贴球面([弯], [摆.经度, 摆.纬度], 缩, -摆.旋转)[0];
        const v = K.向量(经纬[0], 经纬[1]);
        折.push(弯);
        球.push(v);
      }
      if (球.length > 3 && Math.hypot(折[0][0] - 折[折.length - 1][0], 折[0][1] - 折[折.length - 1][1]) < 1e-9) {
        折.pop(); 球.pop();
      }
      if (球.length < 3) return;
      // 不再在这里按世界 x=0 裁剪：球面坐标的 x=0 是 ±90° 经线，不是视角地平线。
      // 背面 / 地平线由 面.js 顶点着色器按视空间 p.x 在片元里 discard，随视角旋转。
      const 加三角 = (a, b, c) => {
        顶点.push(a[0], a[1], a[2], b[0], b[1], b[2], c[0], c[1], c[2]);
      };
      const 切 = 耳切三角(折);
      if (面切开) {
        window.__面切[切.成功 ? '成功' : '失败']++;
        if (window.__面切.环们.length < 256) {
          let 最大 = { 面积: 0, 三点: null };
          for (const [i, j, k] of 切.三角) {
            const 面 = Math.abs(叉2(折[i], 折[j], 折[k])) / 2;
            if (面 > 最大.面积) 最大 = { 面积: 面, 三点: [折[i], 折[j], 折[k]] };
          }
          window.__面切.环们.push({ 点: 折.length, 成功: 切.成功, 三角: 切.三角.length, 最大 });
          window.__面切.覆盖 = (p) => {
            let n = 0;
            for (const [i, j, k] of 切.三角) if (点在三角内(p, 折[i], 折[j], 折[k])) n++;
            return n;
          };
        }
      }
      if (切.成功) {
        for (const [i, j, k] of 切.三角) 加三角(球[i], 球[j], 球[k]);
      } else {
        // 三角化失败时不能再退回三角扇：凹岸会被首点扇形连成横跨的长直边。
        // 标记整层失败，让主渲染退回 Canvas 的 evenodd 填充。
        三角都成功 = false;
      }
    };
    for (const g of 取面组(模)) {
      let 框 = null;
      const 收框 = (号) => {
        const 链 = 模.环[号];
        if (!Array.isArray(链)) return;
        for (const p of 链) {
          if (!Array.isArray(p) || !isFinite(p[0]) || !isFinite(p[1])) continue;
          if (!框) 框 = [p[0], p[1], p[0], p[1]];
          else {
            if (p[0] < 框[0]) 框[0] = p[0];
            if (p[1] < 框[1]) 框[1] = p[1];
            if (p[0] > 框[2]) 框[2] = p[0];
            if (p[1] > 框[3]) 框[3] = p[1];
          }
        }
      };
      收框(g.外);
      for (const 洞 of (g.洞 || [])) 收框(洞);
      const 外起 = 顶点.length / 3;
      加环(g.外);
      const 外数 = 顶点.length / 3 - 外起;
      if (!外数) continue;
      const 洞组 = [];
      for (const 洞 of g.洞 || []) {
        const 起 = 顶点.length / 3;
        加环(洞);
        const 数 = 顶点.length / 3 - 起;
        if (数) 洞组.push({ 起, 数 });
      }
      组们.push({ 外: { 起: 外起, 数: 外数 }, 洞: 洞组 });
      组框们.push(框);
    }
    const 项 = { 签, 顶点: new Float32Array(顶点), 组们, 组框们, 失败: !三角都成功 };
    面缓存.set(模, 项);
    return 项;
  }
  function 备层面GPU(层) {
    if (!投影项.球 || 禁用GPU底图 || !window.面 || !window.面.可用) return false;
    const 项 = 面数据(层);
    if (!项.组们.length || 项.失败) return false;
    window.面.设层(层.id, 项.顶点, 项.组们);
    return true;
  }

  function 备层线GPU(层) {
    if (!投影项.球 || 禁用GPU底图 || !window.矢量 || !window.矢量.可用) return false;
    const 项 = 线数据(层);
    if (!项.数据.length) return false;
    window.矢量.设层(层.id, 项.数据);
    return true;
  }

  // 一个环在屏幕上是否完整且只落成一片（平面跨 180° 经线会拆成多片）
  function 整环屏(链, 到屏) {
    if (!Array.isArray(链) || 链.length < 3) return null;
    for (const 段 of 切片(加密链(链, true))) {
      if (!段.完整 || 段.点.length < 3) continue;
      const 屏 = 段.点.map(到屏);
      if (屏.some((q) => !q)) continue;
      const 片们 = 拆接缝(屏);
      if (片们.length === 1 && 片们[0].length >= 3) return 片们[0];
    }
    return null;
  }

  // 旧层没有 面组：每个环就是一个独立面；新层用 面组 描述外环 + 洞。
  function 取面组(模型) {
    if (Array.isArray(模型.面组) && 模型.面组.length) {
      return 模型.面组.map((g) => ({ 外: g.外, 洞: (g.洞 || []).slice() }));
    }
    return 模型.环.map((_, i) => ({ 外: i, 洞: [] }));
  }

  // 环增加后同步显式面组：否则 取面组() 会继续只认旧组，
  // 新环既不会被填充，也不会进套索候选（手绘面加在同层面层上时不可选）。
  function 加环挂面组(模, 环, 色) {
    const 环号 = 模.环.length;
    模.环.push(环);
    模.级色 = 模.级色 || { 环: [], 开线: [] };
    if (!模.级色.环) 模.级色.环 = [];
    模.级色.环.push(色 == null ? null : 色);
    if (Array.isArray(模.面组) && 模.面组.length) {
      模.面组.push({ 外: 环号, 洞: [] });
    }
  }

  function 球面组签(层, 模型, ctx) {
    const [宽, 高] = 尺寸();
    const 摆 = 层.摆位 || {};
    return [
      投影项.名, 视图.经度, 视图.纬度, 视图.倍率, 视图.转角 || 0,
      宽, 高, 投影代, ctx && ctx.canvas === 画布 ? '屏' : '出', 球面导出签,
      取模型信息(模型).编号, 取几何版本(模型),
      摆.经度, 摆.纬度, 摆.角径, 摆.旋转, 摆.弯曲,
      模型.元.宽, 模型.元.高, 模型.元.弯宽, 模型.元.弯高,
    ].join('|');
  }

  function 取球面组路径(层, 模型, 组, 组号, 签) {
    const 球面投影 = 投影 && typeof 投影.stream === 'function' ? 投影 : 球面导出基;
    if (typeof Path2D !== 'function' || !球面投影 || typeof 球面投影.stream !== 'function') return null;
    let 项 = 面球路径缓存.get(层);
    if (!项 || 项.签 !== 签) {
      项 = { 签, 组: new Map() };
      面球路径缓存.set(层, 项);
    }
    if (项.组.has(组号)) return 项.组.get(组号);
    let 路径 = null;
    try {
      const 外 = 模型.环[组.外];
      if (外) {
        const 外信息 = 取环经纬信息(层, 外, true);
        const 外环 = 取环经纬数组(外信息);
        if (外环) {
          const 坐标 = [修经纬绕向(外环, false)];
          let 成 = true;
          for (const i of 组.洞 || []) {
            const 信息 = 取环经纬信息(层, 模型.环[i], true);
            const 环 = 取环经纬数组(信息);
            if (!环) { 成 = false; break; }
            坐标.push(修经纬绕向(环, true));
          }
          if (成) {
            路径 = new Path2D();
            d3.geoPath(球面投影, 路径)({ type: 'Polygon', coordinates: 坐标 });
          }
        }
      }
    } catch (错) {
      路径 = null;
    }
    项.组.set(组号, 路径);
    return 路径;
  }

  // 判断一个面组是否需要球面裁剪；环可能是模型.环，也可能是遮罩/套索复制出来的数组。
  function 组需要球面(层, 外环, 洞们 = []) {
    const 环们 = [外环, ...(洞们 || [])];
    for (const 环 of 环们) {
      const 信息 = 取环经纬信息(层, 环, true);
      if (信息 && (信息.跨 || 信息.含北 || 信息.含南)) return true;
    }
    return false;
  }

  // 命中用的球面环：只对跨缝/含极点的环返回，供在图形上() 用 d3.geoContains 兜底。
  function 球面命中环(层, 链) {
    const 信息 = 取环经纬信息(层, 链, true);
    if (!信息 || (!信息.跨 && !信息.含北 && !信息.含南)) return null;
    const 环 = 取环经纬数组(信息);
    if (!环) return null;
    const 绕 = 修经纬绕向(环, false);
    return 闭合经纬环(绕);
  }

  // 把面组（模型环或复制环）裁成平面屏幕多边形片。用于遮罩/套索/选中导出：
  // d3 会在 180° 和极点处补出边界，返回的每一片都是可闭合的屏幕多边形。
  function 取球面屏幕片(层, 外环, 洞们 = []) {
    if (投影项.球 || !投影 || typeof 投影.stream !== 'function') return null;
    const 环经纬 = (环, 洞) => {
      const 信息 = 取环经纬信息(层, 环, true);
      const 数组 = 取环经纬数组(信息);
      return 数组 ? 修经纬绕向(数组, 洞) : null;
    };
    const 外 = 环经纬(外环, false);
    if (!外) return null;
    const 坐标 = [外];
    for (const 洞 of (洞们 || [])) {
      const 环 = 环经纬(洞, true);
      if (!环) return null;
      坐标.push(环);
    }
    const 片们 = [];
    let 当 = null;
    const 收 = () => {
      if (当 && 当.length >= 3) 片们.push(当);
      当 = null;
    };
    const 捕获 = {
      beginPath() { 收(); },
      moveTo(x, y) { 收(); 当 = [[x, y]]; },
      lineTo(x, y) { if (!当) 当 = []; 当.push([x, y]); },
      closePath() { 收(); },
      arc() {}, rect() {}, quadraticCurveTo() {}, bezierCurveTo() {},
    };
    try {
      d3.geoPath(投影, 捕获)({ type: 'Polygon', coordinates: 坐标 });
      收();
    } catch (错) {
      return null;
    }
    return 片们.length ? 片们 : null;
  }

  // 一个面组一次 fill('evenodd')：外环 + 所有洞，洞自然透出下层。
  // 正常组用现有单片快速路径；跨 180°/含极点的组在平面投影下用
  // d3.geoPath 做球面预裁剪，再以 Path2D + evenodd 填充。
  // 可选的 取环屏(链) 返回平面缓存记录；有缓存时填充和描边共用同一份屏幕片。
  function 画面组填充(ctx, 模型, 到屏, 色, 取环屏 = null, 层 = null) {
    if (!色) return false;
    const 组们 = Array.isArray(模型.面组) && 模型.面组.length ? 模型.面组 : 取面组(模型);
    if (!组们.length) return false;
    const 球面投影 = 投影 && typeof 投影.stream === 'function' ? 投影 : 球面导出基;
    const 球面可用 = !!(层 && !禁用球面填色 && !投影项.球 && 球面投影 && typeof 球面投影.stream === 'function');
    const 路径签 = 球面可用 ? 球面组签(层, 模型, ctx) : '';
    const 取整屏 = (链) => {
      if (取环屏) {
        const 记 = 取环屏(链);
        return 记 && 记.完整 ? 记.片们[0] : null;
      }
      return 整环屏(链, 到屏);
    };
    let 画了 = false;
    for (let 组号 = 0; 组号 < 组们.length; 组号++) {
      const 组 = 组们[组号];
      let 试过球 = false;
      const 试球 = () => {
        if (!球面可用 || 试过球) return false;
        试过球 = true;
        const t = performance.now();
        const 路径 = 取球面组路径(层, 模型, 组, 组号, 路径签);
        if (!路径) return false;
        ctx.save();
        if (球面导出变换) {
          // 选中层导出的基础投影坐标 → 选中对象裁切坐标。
          ctx.transform(球面导出变换[0], 0, 0, 球面导出变换[0], 球面导出变换[1], 球面导出变换[2]);
        }
        ctx.fillStyle = 色;
        ctx.fill(路径, 'evenodd');
        ctx.restore();
        性能计.球填 += performance.now() - t;
        性能计.球组++;
        画了 = true;
        return true;
      };
      // 已知跨缝/含极点的组直接走球面，避免先做一次注定不完整的快速投影。
      if (球面可用 && 面组需要球面填色(层, 模型, 组) && 试球()) continue;
      const 屏外 = 取整屏(模型.环[组.外]);
      if (!屏外) {
        if (!试过球 && 试球()) continue;
        continue;
      }
      const 洞屏 = [];
      let 缺 = false;
      for (const i of 组.洞 || []) {
        const 屏 = 取整屏(模型.环[i]);
        if (!屏) { 缺 = true; break; }
        洞屏.push(屏);
      }
      if (缺) {
        if (!试过球 && 试球()) continue;
        continue;
      }
      ctx.beginPath();
      ctx.moveTo(屏外[0][0], 屏外[0][1]);
      for (let i = 1; i < 屏外.length; i++) ctx.lineTo(屏外[i][0], 屏外[i][1]);
      ctx.closePath();
      for (const 屏 of 洞屏) {
        ctx.moveTo(屏[0][0], 屏[0][1]);
        for (let i = 1; i < 屏.length; i++) ctx.lineTo(屏[i][0], 屏[i][1]);
        ctx.closePath();
      }
      ctx.fillStyle = 色;
      ctx.fill('evenodd');
      画了 = true;
    }
    return 画了;
  }

  function 面组命中(模型, m) {
    if (!Array.isArray(模型.面组) || !模型.面组.length) return false;
    for (const 组 of 模型.面组) {
      const 外 = 模型.环[组.外];
      if (!外 || !点在环内(m, 外)) continue;
      if ((组.洞 || []).some((i) => 模型.环[i] && 点在环内(m, 模型.环[i]))) continue;
      return true;
    }
    return false;
  }

  function 执行悬停() {
    const t = 探针 ? performance.now() : 0;
    try { return 执行悬停内部.apply(this, arguments); }
    finally { if (探针) 探针.计('执行悬停', performance.now() - t, { 待: 悬停.待 ? 1 : 0 }); }
  }
  function 重建屏幕形状() {
    const t = 探针 ? performance.now() : 0;
    try { return 重建屏幕形状内部.apply(this, arguments); }
    finally { if (探针) 探针.计('重建屏幕形状', performance.now() - t, { 形状: 屏幕形状.length }); }
  }
  function 层屏幕框(层) {
    const t = 探针 ? performance.now() : 0;
    try { return 层屏幕框内部.apply(this, arguments); }
    finally { if (探针) 探针.计('层屏幕框', performance.now() - t); }
  }
  function 指针在任一层屏幕框内(px, py) {
    const t = 探针 ? performance.now() : 0;
    try { return 指针在任一层屏幕框内内部.apply(this, arguments); }
    finally { if (探针) 探针.计('指针框预筛', performance.now() - t); }
  }
  function 设当前层(id, 保多选 = false, 请求心 = true) {
    const t = 探针 ? performance.now() : 0;
    try { return 设当前层内部(id, 保多选, 请求心); }
    finally { if (探针) 探针.计('设当前层', performance.now() - t, { 层: 图层表.length }); }
  }
  function 刷图层列表() {
    const t = 探针 ? performance.now() : 0;
    try { return 刷图层列表内部.apply(this, arguments); }
    finally { if (探针) 探针.计('刷图层列表', performance.now() - t, { 层: 图层表.length }); }
  }
  function 快照(含选 = false) {
    const t = 探针 ? performance.now() : 0;
    try { return 快照内部(含选); }
    finally { if (探针) 探针.计('快照', performance.now() - t); }
  }
  function 记历史() {
    const t = 探针 ? performance.now() : 0;
    try { return 记历史内部.apply(this, arguments); }
    finally { if (探针) 探针.计('记历史', performance.now() - t, { 栈: 历史.栈.length, 字节: 历史.字节 }); }
  }
  async function 保存() {
    const t = 探针 ? performance.now() : 0;
    try { return await 保存内部.apply(this, arguments); }
    finally { if (探针) 探针.计('保存调用', performance.now() - t); }
  }
  function 刷诊断立即() {
    const t = 探针 ? performance.now() : 0;
    try { return 刷诊断立即内部.apply(this, arguments); }
    finally { if (探针) 探针.计('刷诊断立即', performance.now() - t); }
  }
  function 适配() {
    const t = 探针 ? performance.now() : 0;
    try { return 适配内部.apply(this, arguments); }
    finally { if (探针) 探针.计('适配', performance.now() - t, { 画布: [画布.width, 画布.height] }); }
  }

  let 性能帧号 = 0;
  let 性能慢帧时 = 0;
  let 上帧开始 = 0;
  let 上帧切代 = -1, 切后计 = 0;
  let 擦遍时 = 0;       // 最近一次 擦一遍() 的耗时，供下帧诊断日志显示
  function 画立即(rAF时) {
    const 性 = {
      开始: performance.now(), 时: 0, 底图: 0, 层: 0, 总: 0, 回调: 0, 后: 0,
      清: 0, 样式: 0, 网: 0, 网线: 0, 注: 0, 注数: 0, 注背: 0, 注屏: 0,
      地: 0, 地数: 0, 地背: 0, 地屏: 0, 测字: 0,
      面备: 0, 线备: 0, 图备: 0, 提交: 0, 合图: 0, 合图面: 0, 合图线: 0, 球填: 0, 球组: 0,
      面层: 0, 线层: 0, 图层: 0, 层跳: 0, 面组: 0,
      遮罩: 0, 线遮罩: 0, 多选: 0, 选中: 0, 高亮: 0, 顶点: 0, 吸附: 0, 绘制: 0, 擦除: 0, 擦遍: 0, 测距: 0,
      投: 0, 描: 0, 平中: 0, 平未: 0, 平点: 0, 平简: 0, 原中: 0, 原未: 0,
      命: 0, 找点: 0, 找吸: 0, 诊: 0, 画请求: 0, 画合并: 0,
      投影号: 0, 工具号: 0, 开关: 0, 切: 0, 切后: 0,
      可见层: 0, 多选层: 0, 总点: 0, 选中层点: 0, 帧: 0, 倍率: 0, 画布宽: 0, 画布高: 0, dpr: 0,
      直显: 0, 直显失: 0,
      间隔: 0, 排队: 0,
    };
    性.时 = 性.开始;
    性.间隔 = 上帧开始 ? 性.开始 - 上帧开始 : 0;
    性.后 = 上帧结束 ? 性.开始 - 上帧结束 : 0;
    性.排队 = typeof rAF时 === 'number' ? Math.max(0, 性.开始 - rAF时) : 0;
    性.投影号 = 投影表.indexOf(投影项);
    性.工具号 = 工具序号();
    性.开关 = 开关掩码;
    if (上帧切代 !== 切换代) { 切后计 = 0; 上帧切代 = 切换代; }
    else 切后计++;
    性.切 = 切换代; 性.切后 = 切后计;
    上帧开始 = 性.开始;
    性.画请求 = 画请求计; 性.画合并 = 画合并计;
    画请求计 = 0; 画合并计 = 0;
    const 计段 = (名, 做) => {
      const t0 = performance.now();
      try { return 做(); } finally { 性[名] = performance.now() - t0; }
    };
    性能计.签 = 0; 性能计.线建 = 0; 性能计.框 = 0; 性能计.GPU = 0; 性能计.合 = 0;
    性能计.点投 = 0; 性能计.点画 = 0; 性能计.点可见 = 0; 性能计.点总 = 0; 性能计.块框 = 0; 性能计.点球建 = 0; 性能计.网建 = 0; 性能计.模网建 = 0;
    性能计.平投 = 0; 性能计.平中 = 0; 性能计.平未 = 0; 性能计.平点 = 0; 性能计.平简 = 0; 性能计.原中 = 0; 性能计.原未 = 0;
    性能计.球填 = 0; 性能计.球组 = 0;
    const [宽, 高] = 尺寸();
    const glDpr = Math.min(dpr, GL上限dpr);
    // 地球仪圆盘内中性灰、圆外跟主题（深色下像深空）；平面投影整块保持中性灰。
    // 高倍率下球面已经铺满整个视口，圆边和「球外太空」都不可见；继续按真实半径
    // 画超大的弧线/CSS 径向渐变，会让浏览器生成远超视口的临时表面（高倍率卡顿/显存）。
    const 球半径 = 投影项.球 ? 球基准() * 视图.倍率 : 0;
    const 半对角 = Math.hypot(宽 / 2, 高 / 2);
    const 球铺满 = !!(投影项.球 && 球半径 >= 半对角);
    const 用GPU图 = !!(投影项.球 && !禁用GPU底图 && window.图片 && window.图片.可用);
    const 用GPU面 = !!(投影项.球 && !禁用GPU底图 && window.面 && window.面.可用);
    const 用GPU线 = !!(投影项.球 && !禁用GPU底图 && window.矢量 && window.矢量.可用);
    // 直显只能用一张面画布承载整帧的面：图片层会穿插面层，CPU 回退会破坏层序，
    // 这两种情况直接走旧的逐批 drawImage 路径。
    const 有可见图 = 图层表.some((层) => 层.可见 && 层.模型 && 是图模型(层.模型));
    const 直显本帧 = !!(GL直显开关 && 直显层 && !直显禁用 && 用GPU面 && 用GPU线 && !有可见图);
    let 直显失败 = false;
    性.直显 = 直显本帧 ? 1 : 0;
    if (直显层) 设直显可见(直显本帧);
    const 球底色 = 取颜色RGBA(
      window.底图 && window.底图.有图() ? 'rgba(255, 255, 255, 0.12)' : 配色.球面,
      [1, 1, 1, 0.55],
    );
    const t样式 = performance.now();
    舞台.classList.toggle('球', !!投影项.球 && !球铺满);
    if (投影项.球) 舞台.style.setProperty('--球径', (球铺满 ? 半对角 + 1 : 球半径).toFixed(2) + 'px');
    性.样式 = performance.now() - t样式;
    const t清 = performance.now();
    上.save();
    上.setTransform(dpr, 0, 0, dpr, 0, 0);
    上.clearRect(0, 0, 宽, 高);
    上.restore();
    性.清 = performance.now() - t清;
    画底图(宽, 高);
    性.底图 = performance.now() - 性.开始;
    上.setTransform(dpr, 0, 0, dpr, 0, 0);

    if (投影项.球) {
      // 直显时球体底色在面 GL 画布里铺，保证它仍在所有面层之下；旧路径才画在主画布。
      上.fillStyle = window.底图 && window.底图.有图() ? 'rgba(255, 255, 255, 0.12)' : 配色.球面;
      if (球铺满) {
        if (!直显本帧) 上.fillRect(0, 0, 宽, 高);
      } else {
        上.beginPath();
        上.arc(宽 / 2, 高 / 2, 球半径, 0, Math.PI * 2);
        if (!直显本帧) 上.fill();
        上.strokeStyle = 配色.墨淡;
        上.lineWidth = 1;
        上.stroke();
      }
    }

    let 本帧网段 = null;
    let 网线 = 0;
    const 网层 = 全局设定.网层 === '顶' || 全局设定.网层 === '关' ? 全局设定.网层 : '底';
    const 画网 = !探针跳过.网 && 网层 !== '关';
    if (画网 && 网层 === '底') {
      网线 = 计段('网', () => {
        // 最下层：旧路径保持原来的 d3.geoPath 直接描边；直显路径捕获折线交给面 GL。
        if (!直显本帧) return 画经纬网();
        本帧网段 = 经纬网段();
        return 本帧网段.条数;
      });
      性.网线 = 网线 || 0;
    }

    /* 逐层绘制：每层用自己的摆位；洋葱皮时非选中层 ×0.5 */
    const 旧模型 = 模型, 旧参数 = 参数;
    const GPU层们 = [];
    let 面直显成 = false, 线直显成 = false;
    let 图时 = 0, 面时 = 0, 平描时 = 0, 合图时 = 0, 合图面时 = 0, 合图线时 = 0;
    // 面层合批：连续的面层共用一张 GL 画布，只清一次色缓冲、只整屏合成一次。
    // 遇到图片/文字/CPU 线或不可合批的层就先冲刷，保证层序不变。
    const 面参数 = {
      矩阵: 球矩阵列序(), 缩放: 球基准() * 视图.倍率,
      中心x: 宽 / 2, 中心y: 高 / 2, 宽, 高, dpr: glDpr, 滚转: 视图.转角 || 0,
      打底: 直显本帧 ? { 色: 球底色, 半径: 球半径, 铺满: 球铺满 } : null,
      网: 直显本帧 && 网层 === '底' && 本帧网段 && 本帧网段.段们.length ? {
        段们: 本帧网段.段们,
        色: 取颜色RGBA(配色.线, [0.886, 0.851, 0.769, 1]),
        线宽: 0.8,
      } : null,
    };
    const 线参数 = {
      矩阵: 球矩阵列序(),
      缩放: 球基准() * 视图.倍率,
      中心x: 宽 / 2,
      中心y: 高 / 2,
      宽, 高,
      dpr: glDpr,
      滚转: 视图.转角 || 0,
      线宽: 1.4,
    };
    const 面批 = [];
    const 冲面批 = (恢复透明, 强制 = false) => {
      if (!面批.length) return;
      // 直显时把所有面攒成一整批：GL 画布每批都会清色，分批会只剩最后一批。
      // 文字/注记仍然在主画布上，直显层在它下面，所以跳过这些中途冲刷是安全的。
      if (直显本帧 && !强制) return;
      const 原透明 = 上.globalAlpha;
      上.globalAlpha = 1;
      let 成 = false;
      const t = performance.now();
      if (window.面 && window.面.画多层) {
        成 = window.面.画多层(面批, 面参数);
        if (成) {
          面直显成 = 直显本帧;
          if (!直显本帧) { const t图 = performance.now(); 上.drawImage(window.面.画布, 0, 0, 宽, 高); const d图 = performance.now() - t图; 合图时 += d图; 合图面时 += d图; }
        }
      }
      if (!成 && !直显本帧) {
        // 合批失败时逐层退回，视觉与旧路径一致。
        for (const 项 of 面批) {
          if (window.面.画(项.id, 项.色, 项.透明度, 面参数)) { const t图 = performance.now(); 上.drawImage(window.面.画布, 0, 0, 宽, 高); const d图 = performance.now() - t图; 合图时 += d图; 合图面时 += d图; }
        }
      }
      性能计.合 += performance.now() - t;
      上.globalAlpha = 恢复透明;
      面批.length = 0;
    };
    // 球面高倍率时大部分图层已经完全出屏，整层跳过能省掉它的整屏 GL 清屏/合成。
    // 平面不默认裁剪：356 层工作包在 64x 下裁剪 23ms、不裁剪 21ms，原始投影缓存
    // 已让逐点投影不再是瓶颈；`?planecull=1` 可重新打开做对照。
    const 层裁剪 = !禁用层裁剪
      && (投影项.球 ? 视图.倍率 >= 8 : 平面层裁剪);
    const 平面签 = 投影项.球 ? '' : 平面视图签();
    // 地名碰撞排布是全局的（跨图层），每帧先统一算好，逐层绘制时只查结果。
    const 本帧地名布局 = (!探针跳过.地名 && 地名可见()) ? 屏幕地名布局(宽, 高) : null;
    for (const 层 of 图层表) {
      if (!层.可见) continue;
      // 地名文字的 ty/tx 会夹到屏幕边缘：锚点已经在屏外时，文字仍可能贴在边上可见。
      // 因此带地名的层不做整层裁剪，避免高倍率下把屏幕边缘的地名一起跳掉。
      const 有地名 = 地名可见() && !!(层.模型 && 层.模型.地名 && 层.模型.地名.length);
      const 层框 = 层裁剪 && !有地名 ? 层屏幕框(层) : null;
      if (层裁剪 && !有地名 && 层框 &&
          (层框[2] < -24 || 层框[0] > 宽 + 24 || 层框[3] < -24 || 层框[1] > 高 + 24)) { 性.层跳++; continue; }
      模型 = 层.模型;
      参数 = 层.摆位;
      性.图层++;
      if (模型.填充 || (模型.面组 && 模型.面组.length) || 层.面) 性.面层++;
      if (模型.环.length || 模型.开线.length) 性.线层++;
      if (模型.面组 && 模型.面组.length) 性.面组 += 模型.面组.length;
      let 面框 = 层框;
      if (!面框 && 面框开关 && 用GPU面 && !是图模型(模型)
          && (模型.填充 || (模型.面组 && 模型.面组.length))) {
        面框 = 层屏幕框(层);
      }
      // 平面复用球面 `线数据` 的加密/贴球面结果，只额外做最后一次 d3 投影。
      let 取平面屏 = null;
      if (!投影项.球 && !是图模型(模型) && (模型.环.length || 模型.开线.length)) {
        const 线 = 线数据(层);
        if (线 && 线.链缓存) {
          // 链缓存自带的身份映射同时就是「链数组 → 加密/贴球面项」，
          // 平面不必每层每帧再建一张 Map。
          const 映射 = 线.链缓存.映射;
          取平面屏 = (链, 闭合) => 取平面链屏(链, 映射 && 映射.get(链), !!闭合, 平面签);
        }
      }
      // 大层只在视口附近的块里提交面组/线段；整层都可见时返回 null。
      const 分块 = 分块可见项(层, 宽, 高);
      // 面层且线走 GPU 时合批；带注记/地名的层仍然可以进批，
      // 但画文字前必须冲刷，否则文字会被随后的面盖住。
      const 可批面 = !!(!探针跳过.面填充 && 用GPU面 && 用GPU线 && 模型.填充 && 模型.环.length &&
        !是图模型(模型));
      let 面已备 = false;
      if (可批面) {
        const t备 = performance.now();
        面已备 = 备层面GPU(层);
        性.面备 += performance.now() - t备;
      }
      if (!面已备) 冲面批(1);
      const 层明 = 层.明度 == null ? 1 : 层.明度;
      const 填色 = 模型 && 模型.填充 ? 调明度(模型.填充, 层明) : null;
      上.globalAlpha = (层.透明 == null ? 1 : 层.透明) * ((洋葱皮 && 选中层 && 层.id !== 选中层.id) ? 0.5 : 1);
      const 原墨 = 配色.墨, 原陆 = 配色.陆面, 原点 = 配色.强调;
      配色.墨 = 调明度(原墨, 层明);
      配色.陆面 = 调明度(原陆, 层明);
      配色.强调 = 调明度(原点, 层明);
      // 图片层：按网格切片贴图，弯曲/旋转/球面投影都跟着每个格子的四边形走
      if (是图模型(模型)) {
        let 图备成 = false;
        if (用GPU图) {
          const t备 = performance.now();
          图备成 = 备图片GPU(层);
          性.图备 += performance.now() - t备;
        }
        if (图备成) {
          if (window.图片.画([{ id: 层.id, alpha: 上.globalAlpha, 明度: 层明 }], {
            矩阵: 球矩阵列序(), 缩放: 球基准() * 视图.倍率,
            中心x: 宽 / 2, 中心y: 高 / 2, 宽, 高, dpr: glDpr, 滚转: 视图.转角 || 0,
          })) {
            const 原透明 = 上.globalAlpha;
            上.globalAlpha = 1; // GPU 纹理已带层透明，合成时不能再乘一次
            const t合图 = performance.now();
            上.drawImage(window.图片.画布, 0, 0, 宽, 高);
            合图时 += performance.now() - t合图;
            上.globalAlpha = 原透明;
          }
        } else {
          const t图 = performance.now(); 画图片层(上, 层, false); 图时 += performance.now() - t图;
        }
      }
      let 面已GPU = false;
      if (面已备) {
        面已GPU = true;
        面批.push({ id: 层.id, 色: 色数组(填色), 透明度: 上.globalAlpha, 框: 面框, 组号们: 分块 && 分块.面组号们 });
      }

    // 形状：逐顶点投影，直接画在画布上。
    // 不走 d3 的球面多边形填充——极点附近的环在经纬度空间里会绕极一周，
    // d3 会把它理解成「整个可见半球」，画出来就是一整块颜色 + 一圈粗边。
    function 到屏幕(点) {
      const p = 投影(投(点));
      return p && isFinite(p[0]) && isFinite(p[1]) ? p : null;
    }

    // 球面优先用 GPU 模板缓冲填面，保留洞；失败时退回 Canvas evenodd。
    let 组填负责 = false;
    if (!探针跳过.面填充 && !面已GPU && 模型.填充 && 模型.环.length) {
      // 直显模式下面批已经清过一次色；这里再单层 画() 会清掉整批面并破坏层序，
      // 记一次失败，本帧结束后回退到旧路径，下一帧重新按批合成。
      if (直显本帧) 直显失败 = true;
      let 画成 = false;
      let 面画成 = false;
      if (用GPU面 && !直显本帧) {
        const t备 = performance.now();
        面画成 = 备层面GPU(层);
        性.面备 += performance.now() - t备;
      }
      if (面画成) {
        const 原透明 = 上.globalAlpha;
        上.globalAlpha = 1; // GPU 盖片已乘层透明，合成时不能再乘一次
        if (window.面.画(层.id, 色数组(填色), 原透明, {
          矩阵: 球矩阵列序(), 缩放: 球基准() * 视图.倍率,
          中心x: 宽 / 2, 中心y: 高 / 2, 宽, 高, dpr: glDpr, 滚转: 视图.转角 || 0,
        }, 面框)) {
          上.drawImage(window.面.画布, 0, 0, 宽, 高);
          画成 = true;
        }
        上.globalAlpha = 原透明;
      }
      if (!画成 && 模型.填充 && 模型.环.length) {
        const t面 = performance.now();
        // 平面统一按面组填：没有显式面组的旧层在画面组填充里按“每环一组”处理，
        // 正常环仍走快速路径，问题环才走 d3 球面裁剪；描边仍由下面的环循环负责。
        if (!投影项.球) {
          组填负责 = 画面组填充(上, 模型, 到屏幕, 填色, 取平面屏 ? (链) => 取平面屏(链, true) : null, 层);
        } else if (模型.面组 && 模型.面组.length) {
          画面组填充(上, 模型, 到屏幕, 填色, 取平面屏 ? (链) => 取平面屏(链, true) : null, 层);
        }
        面时 += performance.now() - t面;
      }
      面已GPU = 画成;
    }

    const 平投前 = 取平面屏 ? 性能计.平投 : 0;
    const t平描 = 取平面屏 ? performance.now() : 0;
    for (let 环号 = 0; 环号 < 模型.环.length; 环号++) {
      const 链 = 模型.环[环号];
      const 原线色 = (模型.级色 && 模型.级色.环 && 模型.级色.环[环号]) || null;
      const 线色 = 原线色 ? 调明度(原线色, 层明) : 配色.墨;
      if (链.length < 3) continue;
      const 需填 = !!(!探针跳过.面填充 && 模型.填充 && !面已GPU && !组填负责 && !(模型.面组 && 模型.面组.length));
      if (直显本帧 && 需填) 直显失败 = true;
      if (探针跳过.线描边 && !需填) continue;
      if (用GPU线 && !需填) continue;
      if (取平面屏) {
        const 记 = 取平面屏(链, true);
        if (!记) continue;
        const 整环 = 记.完整;
        // 填充保持完整屏幕片；只有描边吃低倍率亚像素抽稀，避免面边界变化。
        if (需填 && 整环) {
          上.fillStyle = 填色;
          for (const 片 of 记.片们) {
            上.beginPath();
            上.moveTo(片[0][0], 片[0][1]);
            for (let i = 1; i < 片.length; i++) 上.lineTo(片[i][0], 片[i][1]);
            上.closePath();
            上.fill();
          }
        }
        上.strokeStyle = 线色;
        上.lineWidth = 1.4;
        for (const 片 of 记.描片们) {
          上.beginPath();
          上.moveTo(片[0][0], 片[0][1]);
          for (let i = 1; i < 片.length; i++) 上.lineTo(片[i][0], 片[i][1]);
          if (整环) 上.closePath();
          上.stroke();
        }
        continue;
      }
      for (const 段 of 切片(加密链(链, true))) {
        if (段.点.length < 3) continue;
        const 屏 = 段.点.map(到屏幕);
        if (屏.some((q) => !q)) continue;
        const 片们 = (需填 || !用GPU线) ? 拆接缝(屏) : null;
        if (需填) {
          const 整环 = 片们.length === 1;
          for (const 片 of 片们) {
            上.beginPath();
            上.moveTo(片[0][0], 片[0][1]);
            for (let i = 1; i < 片.length; i++) 上.lineTo(片[i][0], 片[i][1]);
            if (整环) 上.closePath();
            if (段.完整 && 整环) { 上.fillStyle = 填色; 上.fill(); }
            if (!用GPU线) { 上.strokeStyle = 线色; 上.lineWidth = 1.4; 上.stroke(); }
          }
        } else if (!用GPU线) {
          const 整环 = 片们.length === 1;
          for (const 片 of 片们) {
            上.beginPath();
            上.moveTo(片[0][0], 片[0][1]);
            for (let i = 1; i < 片.length; i++) 上.lineTo(片[i][0], 片[i][1]);
            // 模型.环 不重复存首点，最后一条边必须靠 closePath 补上；
            // 只在未跨接缝时闭合，拆开的两片不能连成假弦。
            if (段.完整 && 整环) 上.closePath();
            上.strokeStyle = 线色; 上.lineWidth = 1.4; 上.stroke();
          }
        }
      }
    }

    if (!探针跳过.线描边 && !用GPU线) for (let 线号 = 0; 线号 < 模型.开线.length; 线号++) {
      const 链 = 模型.开线[线号];
      if (链.length < 2) continue;
      const 原线色 = (模型.级色 && 模型.级色.开线 && 模型.级色.开线[线号]) || null;
      const 线色 = 原线色 ? 调明度(原线色, 层明) : 配色.墨;
      if (取平面屏) {
        const 记 = 取平面屏(链, false);
        if (!记) continue;
        上.strokeStyle = 线色; 上.lineWidth = 1.4;
        for (const 片 of 记.描片们) {
          上.beginPath();
          上.moveTo(片[0][0], 片[0][1]);
          for (let i = 1; i < 片.length; i++) 上.lineTo(片[i][0], 片[i][1]);
          上.stroke();
        }
        continue;
      }
      for (const 段 of 切片(加密链(链, false))) {
        if (段.点.length < 2) continue;
        const 屏 = 段.点.map(到屏幕);
        if (屏.some((q) => !q)) continue;
        if (!用GPU线) {
          const 原线色 = (模型.级色 && 模型.级色.开线 && 模型.级色.开线[线号]) || null;
          const 线色 = 原线色 ? 调明度(原线色, 层明) : 配色.墨;
          for (const 片 of 拆接缝(屏)) {
            上.beginPath();
            上.moveTo(片[0][0], 片[0][1]);
            for (let i = 1; i < 片.length; i++) 上.lineTo(片[i][0], 片[i][1]);
            上.strokeStyle = 线色; 上.lineWidth = 1.4; 上.stroke();
          }
        }
      }
    }
    if (t平描) 平描时 += performance.now() - t平描 - (性能计.平投 - 平投前);

    if (用GPU线 && !探针跳过.线描边) {
      const t备 = performance.now();
      const 线备成 = 备层线GPU(层);
      性.线备 += performance.now() - t备;
      if (线备成) GPU层们.push({ id: 层.id, alpha: 上.globalAlpha, 明度: 层明, 范围们: 分块 && 分块.线范围们 });
    }

    // 注记点（球类要挡住背面）
    if (!探针跳过.注记 && 模型.注记.length) {
      const t注 = performance.now();
      性.注数 += 模型.注记.length;
      冲面批(上.globalAlpha);
      const 缩 = 参数.角径 / Math.max(1e-9, 模型.元.高);
      const 心经纬 = 投影项.球 ? K.经纬(球心方向()) : null;
      上.fillStyle = 配色.强调;
      for (const 平面 of 模型.注记) {
        const 弯 = 弯点(平面, 参数.弯曲, ...弯宽高(模型));
        const 经纬 = K.贴球面([弯], [参数.经度, 参数.纬度], 缩, -参数.旋转)[0];
        if (心经纬 && K.角距(心经纬, 经纬) > 90) { 性.注背++; continue; }
        const p = 到屏幕(经纬);
        if (!p) continue;
        性.注屏++;
        上.beginPath();
        上.arc(p[0], p[1], 2.2, 0, Math.PI * 2);
        上.fill();
      }
      性.注 += performance.now() - t注;
    }

    // 摆位点（红点）
    // 只有地名的层不再额外画这个红点：地名点默认隐藏，选中后才画强调色锚点。
    const 只有地名 = !!((模型.地名 || []).length && !模型.环.length && !模型.开线.length && !模型.注记.length);
    if (!投影项.球 && !只有地名) {
      const p = 到屏幕([参数.经度, 参数.纬度]);
      if (p) {
        上.fillStyle = '#b5533b';
        上.beginPath(); 上.arc(p[0], p[1], 3, 0, Math.PI * 2); 上.fill();
      }
    }

    // 地点标签：碰撞箱来自文字包围盒，重叠时按最近空位移动，并用引线指回锚点。
    const 地名们 = 模型.地名 || [];
    if (!探针跳过.地名 && 地名们.length && 地名可见()) {
      const t地 = performance.now();
      性.地数 += 地名们.length;
      冲面批(上.globalAlpha);
      const 心经纬 = 投影项.球 ? K.经纬(球心方向()) : null;
      const 地选 = !!(选中 && 选中层 && 选中层.id === 层.id);
      const 悬停地 = (悬停.地名 && 悬停.地名.层 === 层) ? 悬停.地名.地 : null;
      const 点们 = [];
      const 层项们 = [];
      const 布局 = 本帧地名布局;
      for (const 地 of 地名们) {
        const 平面 = 地 && 地.点;
        if (!Array.isArray(平面) || !isFinite(平面[0]) || !isFinite(平面[1])) continue;
        const 文 = String(地.文 == null ? '' : 地.文);
        const 项 = 文 && 布局 ? 布局.按地.get(地) : null;
        if (文 && !项) continue;
        let 锚 = 项 ? 项.锚 : 地名锚点屏(模型, 参数, 地, 心经纬);
        if (!锚) { 性.地背++; continue; }
        if (锚[1] < -40 || 锚[1] > 高 + 40 || 锚[0] < -360 || 锚[0] > 宽 + 360) continue;
        const 倍 = 当前字号倍率();
        // 空文只可能是“新建地点”的临时层；保留点，否则输入期间完全不可见。
        // 悬停到文字上也显示点，避免只有点下去才看见锚点而误拖动。
        if (!文 || 地选 || 地 === 悬停地) {
          点们.push([锚[0], 锚[1], 3 * 倍]);
        }
        if (项 && 项.显示) {
          性.地屏++;
          层项们.push(项);
        }
      }
      if (层项们.length) {
        上.save();
        上.textAlign = 'center';
        上.textBaseline = 'middle';
        上.lineJoin = 'round';
        const 原透明 = 上.globalAlpha;
        上.strokeStyle = 配色.墨;
        上.lineCap = 'round';
        上.globalAlpha = 原透明 * 0.65;
        for (const 项 of 层项们) {
          const 段们 = 地名引线片段们(项, 布局);
          if (!段们) continue;
          上.lineWidth = Math.max(1, 项.字号 * 0.08);
          for (const 段 of 段们) {
            上.beginPath();
            上.moveTo(段[0], 段[1]);
            上.lineTo(段[2], 段[3]);
            上.stroke();
          }
        }
        上.globalAlpha = 原透明;
        for (const 项 of 层项们) {
          上.font = 项.字体;
          上.strokeStyle = 'rgba(243, 243, 243, 0.92)';
          上.lineWidth = Math.max(2, 项.字号 * 0.22);
          上.strokeText(项.文, 项.cx, 项.cy);
          上.fillStyle = 配色.墨;
          上.fillText(项.文, 项.cx, 项.cy);
          性.测字++;
        }
        上.restore();
      }
      if (点们.length) {
        上.fillStyle = 配色.强调;
        for (const [x, y, r] of 点们) {
          上.beginPath();
          上.arc(x, y, r, 0, Math.PI * 2);
          上.fill();
        }
      }
      性.地 += performance.now() - t地;
    }

      配色.墨 = 原墨; 配色.陆面 = 原陆; 配色.强调 = 原点;
    }
    // 先把最后一批面合成到主画布，再画 GPU 线；线必须盖在面之上。
    冲面批(1, true);
    if (直显本帧 && !面直显成) {
      // 没有可画的面（全隐藏/探针跳过/合批失败）也要清掉上一帧的面并补球体底色。
      if (window.面 && window.面.清空) window.面.清空(面参数);
    }
    // 所有可见层的线合到一次 WebGL 绘制/一次合成，避免每层清屏和整屏 drawImage。
    // 线在填充之上；选中框、顶点和遮罩仍由后面的 2D 覆盖层画在最上面。
    if (直显本帧) {
      上.globalAlpha = 1;
      if (GPU层们.length) {
        const tGPU = performance.now();
        线直显成 = window.矢量.画(GPU层们, 线参数);
        性能计.GPU += performance.now() - tGPU;
      }
      if (!线直显成 && window.矢量.清空) window.矢量.清空(线参数);
    } else if (GPU层们.length) {
      上.globalAlpha = 1;
      const tGPU = performance.now();
      const GPU画成 = window.矢量.画(GPU层们, 线参数);
      性能计.GPU += performance.now() - tGPU;
      if (GPU画成) {
        const t合 = performance.now();
        上.drawImage(window.矢量.画布, 0, 0, 宽, 高);
        const 线图时 = performance.now() - t合;
        合图时 += 线图时; 合图线时 += 线图时;
        性能计.合 += 线图时;
      }
    }
    上.globalAlpha = 1;
    模型 = 旧模型; 参数 = 旧参数;
    // 最上层：等所有面、线、地名都画完后再补网格；直显时主画布本来就在
    // 面/线 GL 层之上，所以这里重描折线即可，不增加全屏画布。
    if (画网 && 网层 === '顶') {
      网线 = 计段('网', () => {
        if (直显本帧) {
          本帧网段 = 经纬网段();
          return 描经纬网段(上, 本帧网段);
        }
        return 画经纬网();
      });
      性.网线 = 网线 || 0;
    }
    性.图 = 图时; 性.面 = 面时; 性.描 = 平描时; 性.合图 = 合图时; 性.合图面 = 合图面时; 性.合图线 = 合图线时; 性.提交 = 性能计.GPU;
    性.投 = 性能计.平投; 性.平中 = 性能计.平中; 性.平未 = 性能计.平未; 性.平点 = 性能计.平点; 性.平简 = 性能计.平简; 性.原中 = 性能计.原中; 性.原未 = 性能计.原未;
    性.球填 = 性能计.球填; 性.球组 = 性能计.球组;
    性.层 = performance.now() - 性.开始 - 性.底图;

    计段('遮罩', 画面遮罩);
    计段('线遮罩', 画线遮罩);
    计段('多选', 画多选框);
    计段('选中', 画选中框);
    计段('高亮', 画高亮线);
    计段('顶点', 画顶点);
    计段('吸附', 画吸附点);
    计段('绘制', 画绘制线);
    计段('擦除', 画擦除圈);
    计段('测距', 画测距);
    更新光标();
    性.擦遍 = 擦遍时; 擦遍时 = 0;
    性.签 = 性能计.签; 性.线建 = 性能计.线建; 性.框 = 性能计.框;
    性.命 = 性能计.命; 性.GPU = 性能计.GPU; 性.合 = 性能计.合; 性.诊 = 性能计.诊;
    性.点投 = 性能计.点投; 性.点画 = 性能计.点画; 性.点可见 = 性能计.点可见; 性.点总 = 性能计.点总;
    性.块框 = 性能计.块框; 性.点球建 = 性能计.点球建; 性.网建 = 性能计.网建; 性.模网建 = 性能计.模网建; 性.找点 = 性能计.找点; 性.找吸 = 性能计.找吸;
    性.总 = performance.now() - 性.开始;
    性.帧 = ++性能帧号;
    性.倍率 = 视图.倍率;
    性.画布宽 = 宽; 性.画布高 = 高; 性.dpr = dpr;
    性.可见层 = 0; 性.总点 = 0;
    for (const 层 of 图层表) {
      if (!层.可见 || !层.模型) continue;
      性.可见层++;
      性.总点 += 取总点(层.模型);
    }
    性.多选层 = 多选.size;
    性.选中层点 = 模型 ? 取总点(模型) : 0;
    性.直显失 = 直显失败 ? 1 : 0;
    性.回调 = performance.now() - 性.开始;
    window.__性能 = 性;
    const 日志 = window.__性能日志 || (window.__性能日志 = []);
    日志.push({ ...性 });
    if (日志.length > 600) 日志.shift();
    if (探针) { 探针.执行同步(); 探针.帧(性); }
    上帧结束 = performance.now();
    性能计.命 = 0; 性能计.找点 = 0; 性能计.找吸 = 0; 性能计.诊 = 0;
    // 单帧超过 500ms 时立刻落一份到 localStorage：即使随后整页卡死、只能刷新，
    // 刷新后仍能从诊断导出里拿到这次慢帧的分段耗时。
    if (性.总 > 500 && performance.now() - 性能慢帧时 > 1000) {
      性能慢帧时 = performance.now();
      window.__慢帧 = { ...性 };
      try {
        localStorage.setItem('awuwa-慢帧', JSON.stringify({
          时: new Date().toISOString(),
          性能: { ...性 },
          日志: (window.__性能日志 || []).slice(-60),
        }));
      } catch (错) { /* 本地存储不可用时忽略 */ }
    }
    // 本帧发现直显无法保序（CPU 回退/单层重画）：下一帧改走旧的逐批合成路径。
    // 本帧的直显层已经画出，先保留；下一帧开头会自动隐藏它们。
    if (直显失败) { 直显禁用 = true; 画(); }
  }

  // 重绘合并到一帧：滚轮/拖动连续触发时不再每个事件都同步重绘
  let 画待 = 0;
  let 画请求计 = 0, 画合并计 = 0;
  function 画() {
    画请求计++;
    if (画待) { 画合并计++; return; }
    画待 = requestAnimationFrame((t) => {
      画待 = 0;
      画立即(t);
      if (地形模式) 画地形();
    });
  }

  // 当前选框在模型坐标里的中心。橡皮擦改的是模型顶点，不能再用摆位锚点当旋转中心。
  function 选中框模型中心() {
    if (!模型) return null;
    if (是图模型(模型)) return [0, 0];
    const 盒 = 模型框(模型);
    return 盒 ? [(盒[0] + 盒[2]) / 2, (盒[1] + 盒[3]) / 2] : null;
  }

  // 选中框 + 四角缩放手柄 + 顶部旋转手柄
  // 框画在「模型自身坐标」里，再走同一条 弯点→贴球面 的路，所以它跟着弯曲变成扇形、
  // 也跟着地球仪倾斜；扫角为 0 时就是普通的（可能倾斜的）矩形。
  function 画选中框() {
    手柄 = null;
    if (!选中 || !模型 || 工具 !== '选择') return;
    let x0, y0, x1, y1;
    if (是图模型(模型)) {
      x0 = -模型.元.宽 / 2; y0 = -模型.元.高 / 2;
      x1 = 模型.元.宽 / 2; y1 = 模型.元.高 / 2;
    } else {
      const 盒 = 模型框(模型);
      if (!盒) return;
      x0 = 盒[0]; y0 = 盒[1]; x1 = 盒[2]; y1 = 盒[3];
    }

    // 把屏幕上的 6px 内边距换算回平面单位（缩放系数与像素比例都取自当前视图）
    // 平面坐标会被 贴球面 乘以 缩，所以换算要连 缩 一起除掉，否则内边距会被放大十几倍
    const 缩 = 参数.角径 / Math.max(1e-9, 模型.元.高);
    const 比例 = (投影项.球 ? 球基准() : 基准()) * 视图.倍率 * D2R * 缩;
    const 边 = 6 / Math.max(1e-9, 比例);
    x0 -= 边; y0 -= 边; x1 += 边; y1 += 边;

    const 采 = (a, b, n) => {
      const 点 = [];
      for (let i = 0; i <= n; i++) 点.push([a[0] + (b[0] - a[0]) * (i / n), a[1] + (b[1] - a[1]) * (i / n)]);
      return 点;
    };
    const 左 = x0, 右 = x1, 底 = y0, 顶 = y1;
    const 框边 = [
      采([左, 顶], [右, 顶], 24),
      采([右, 顶], [右, 底], 8),
      采([右, 底], [左, 底], 24),
      采([左, 底], [左, 顶], 8),
    ];

    上.save();
    上.setLineDash([5, 4]);
    上.strokeStyle = 配色.强调;
    上.lineWidth = 1;
    for (const 边链 of 框边) {
      const 屏边 = 边链.map(平面到屏幕).filter(Boolean);
      if (屏边.length < 2) continue;
      for (const 片 of 拆接缝(屏边)) {
        上.beginPath();
        上.moveTo(片[0][0], 片[0][1]);
        for (let i = 1; i < 片.length; i++) 上.lineTo(片[i][0], 片[i][1]);
        上.stroke();
      }
    }
    上.setLineDash([]);

    const 角 = [
      平面到屏幕([左, 顶]), 平面到屏幕([右, 顶]),
      平面到屏幕([右, 底]), 平面到屏幕([左, 底]),
    ].filter(Boolean);
    for (const [x, y] of 角) {
      上.fillStyle = 配色.纸;
      上.strokeStyle = 配色.强调;
      上.beginPath();
      上.rect(x - 4, y - 4, 8, 8);
      上.fill();
      上.stroke();
    }

    // 旋转手柄：从顶边中点沿「局部正北」往外推 22px
    const 顶中 = 平面到屏幕([(左 + 右) / 2, 顶]);
    const 外点 = 平面到屏幕([(左 + 右) / 2, 顶 + 边 * 4]);
    if (顶中 && 外点) {
      let dx = 外点[0] - 顶中[0], dy = 外点[1] - 顶中[1];
      const 长 = Math.hypot(dx, dy) || 1;
      const 旋点 = [顶中[0] + (dx / 长) * 22, 顶中[1] + (dy / 长) * 22];
      上.beginPath();
      上.moveTo(顶中[0], 顶中[1]);
      上.lineTo(旋点[0], 旋点[1]);
      上.stroke();
      上.beginPath();
      上.arc(旋点[0], 旋点[1], 7, 0, Math.PI * 2);
      上.fillStyle = 配色.纸;
      上.fill();
      上.stroke();
      上.fillStyle = 配色.强调;
      上.font = '9px system-ui, sans-serif';
      上.textAlign = 'center';
      上.textBaseline = 'middle';
      上.fillText('↻', 旋点[0], 旋点[1]);
      if (角.length === 4) {
        const xs = 角.map((q) => q[0]), ys = 角.map((q) => q[1]);
        手柄 = {
          框: [Math.min(...xs), Math.min(...ys), Math.max(...xs), Math.max(...ys)],
          角点: 角, 旋点, 顶中,
        };
      }
    }
    上.restore();
  }

  // 多选时，当前层仍有完整手柄；其它选中层各画一个屏幕空间虚线框，
  // 让人一眼看出「这些层都在多选里」，而不是只亮最后点的那一层。
  function 画多选框() {
    if (!选中 || !选中层 || 多选.size <= 1 || 工具 !== '选择') return;
    const 旧模型 = 模型, 旧参数 = 参数;
    for (const 层 of 图层表) {
      if (!层.可见 || !层.模型 || !多选.has(层.id) || 层.id === 选中层.id) continue;
      模型 = 层.模型; 参数 = 层.摆位;
      let x0 = Infinity, y0 = Infinity, x1 = -Infinity, y1 = -Infinity;
      const 收 = (q) => {
        const p = q && 平面到屏幕(q);
        if (!p || !isFinite(p[0]) || !isFinite(p[1])) return;
        if (p[0] < x0) x0 = p[0];
        if (p[1] < y0) y0 = p[1];
        if (p[0] > x1) x1 = p[0];
        if (p[1] > y1) y1 = p[1];
      };
      if (是图模型(层.模型)) {
        const 半宽 = 层.模型.元.宽 / 2, 半高 = 层.模型.元.高 / 2;
        for (const q of [[-半宽, -半高], [半宽, -半高], [半宽, 半高], [-半宽, 半高]]) 收(q);
      } else {
        for (const 链 of 层.模型.环.concat(层.模型.开线)) for (const q of 链) 收(q);
      }
      if (!isFinite(x0) || !isFinite(y0)) continue;
      上.save();
      上.setLineDash([3, 3]);
      上.strokeStyle = 配色.强调;
      上.globalAlpha = 0.7;
      上.lineWidth = 1;
      上.strokeRect(x0 - 2, y0 - 2, x1 - x0 + 4, y1 - y0 + 4);
      上.restore();
    }
    模型 = 旧模型; 参数 = 旧参数;
  }

  /* ══ 诊断栏 ════════════════════════════════════════════ */

  function 格式经度(λ) {
    const 值 = Math.abs(λ).toFixed(8);
    return `${值}° ${λ >= 0 ? 'E' : 'W'}`;
  }
  function 格式纬度(φ) {
    const 值 = Math.abs(φ).toFixed(8);
    return `${值}° ${φ >= 0 ? 'N' : 'S'}`;
  }

  // 诊断栏最多 12–13Hz 更新：pointermove/滚轮/拖动分支会重复调用它，
  // 每次都重建 innerHTML 会造成无谓的 DOM/布局抖动。首次调用立即更新，
  // 80ms 内的后续调用合并成一次尾随更新，最终状态不会丢。
  let 诊断上次 = -1e9, 诊断待 = 0;
  function 刷诊断() {
    // 套索/橡皮拖动期间不做底栏统计（大图层的顶点数扫描、面积计算会抢帧）；
    // 手势松开后 pointerup 会正常补一次。
    if ((面拖拽 && 面拖拽.拖动) || (工具 === '擦除' && 擦按下)) {
      if (诊断待) { clearTimeout(诊断待); 诊断待 = 0; }
      return;
    }
    if (诊断待) return;
    const 等 = 80 - (performance.now() - 诊断上次);
    if (等 <= 0) { 刷诊断立即(); return; }
    诊断待 = setTimeout(() => { 诊断待 = 0; 刷诊断立即(); }, 等);
  }
  function 刷诊断立即内部() {
    const t诊 = performance.now();
    // 底栏始终显示同一组信息，不随工具切换或有无选中层而消失
    const 环们 = (模型 && 模型.环) || [];
    const 线们 = (模型 && 模型.开线) || [];
    const 注们 = (模型 && 模型.注记) || [];
    const 地们 = (模型 && 模型.地名) || [];
    const 顶点数 = 取总点(模型);
    const 显 = 全局设定.显示;
    const 件 = [];
    if (显.顶点数) 件.push(['顶点', 顶点数]);
    if (显.环数) 件.push(['环', 环们.length]);
    if (显.开放折线数) 件.push(['开放折线', 线们.length]);
    if (显.注记点数) 件.push(['注记点', 注们.length]);
    if (显.地点数) 件.push(['地点', 地们.length]);
    if (显.面积) {
      const 面积 = 当前面面积();
      if (面积 != null && isFinite(面积) && 面积 > 0) {
        const 平方 = 面积 * 全局设定.半径 * 全局设定.半径;
        if (isFinite(平方) && 平方 > 0) 件.push(['面积：', 格式面积(平方)]);
      }
    }
    if (显.视图中心) 件.push(['视图中心', `${格式经度(显示经度值(视图.经度))} ${格式纬度(视图.纬度)}`]);
    if (显.指针位置) 件.push(['指针', 指针 ? `${格式经度(显示经度值(指针[0]))} ${格式纬度(指针[1])}` : '—']);
    const 显示 = 件.length > 0;
    if (诊断栏.hidden === 显示) {
      诊断栏.hidden = !显示;
      if (typeof 量底栏 === 'function') 量底栏();
    }
    诊断栏.innerHTML = 件.map(([名, 值]) => `<span><b>${名}</b>${/：$/.test(名) ? '' : ' '}${值}</span>`).join('');
    性能计.诊 += performance.now() - t诊;
    诊断上次 = performance.now();
  }

  // 球面面积：d3.geoArea 对同一环的两种绕向分别给出「小区域 / 补集」，
  // 这里统一取较小的一块；洞按外环面积扣除。面的边缘按大圆处理。
  function 闭合经纬环(环) {
    if (!Array.isArray(环) || 环.length < 3) return null;
    const 闭 = [];
    for (const p of 环) {
      if (!p || !isFinite(p[0]) || !isFinite(p[1])) return null;
      闭.push([Number(p[0]), Number(p[1])]);
    }
    if (闭.length < 3) return null;
    const a = 闭[0], b = 闭[闭.length - 1];
    if (Math.abs(a[0] - b[0]) > 1e-9 || Math.abs(a[1] - b[1]) > 1e-9) 闭.push([a[0], a[1]]);
    return 闭;
  }

  function 球面环面积(环) {
    const 闭 = 闭合经纬环(环);
    if (!闭) return 0;
    const 原 = d3.geoArea({ type: 'Polygon', coordinates: [闭] });
    if (!isFinite(原) || 原 <= 0) return 0;
    const 四π = 4 * Math.PI;
    return Math.max(0, Math.min(原, 四π - 原));
  }

  function 层环经纬(层, 环) {
    if (!层 || !层.模型 || !Array.isArray(环)) return null;
    const 出 = [];
    for (const p of 环) 出.push(层到经纬(层, p));
    return 出;
  }

  function 遮罩球面面积(罩) {
    const 层 = 图层表.find((l) => l.id === 罩.层id);
    if (!层 || !层.模型) return 0;
    let 面积 = 球面环面积(层环经纬(层, 罩.环));
    for (const 洞 of 罩.洞 || []) 面积 -= 球面环面积(层环经纬(层, 洞));
    return Math.max(0, 面积);
  }

  function 面层球面面积(层) {
    if (!层 || !层.模型) return 0;
    const 模 = 层.模型;
    const 组们 = Array.isArray(模.面组) && 模.面组.length
      ? 模.面组
      : 模.环.map((_, i) => ({ 外: i, 洞: [] }));
    let 总 = 0;
    for (const 组 of 组们) {
      const 外 = 模.环[组.外];
      if (!外) continue;
      let 面积 = 球面环面积(层环经纬(层, 外));
      for (const i of 组.洞 || []) 面积 -= 球面环面积(层环经纬(层, 模.环[i]));
      if (面积 > 0) 总 += 面积;
    }
    return 总;
  }

  function 格式面积(v) {
    if (!isFinite(v) || v <= 0) return '';
    return (v >= 1 ? v.toFixed(2) : v.toFixed(4)) + ' km²';
  }

  function 是面图层(层) {
    return !!(层 && 层.模型 && !是图模型(层.模型) && (
      层.面
      || (Array.isArray(层.模型.面组) && 层.模型.面组.length)
      || 层.模型.填充
    ));
  }

  // 底栏面积：临时面遮罩优先；否则看当前选中的面图层。面积单位是球面立体角，
  // 最后乘全局设定里的星球半径平方得到 km²。
  function 当前面面积() {
    const 半径 = Number(全局设定.半径);
    if (!isFinite(半径) || 半径 <= 0) return null;
    if (工具 === '面' && 面遮罩们.length) {
      let 键 = 'M|' + 半径 + '|' + 面遮罩版本;
      for (const 罩 of 面遮罩们) {
        const 层 = 图层表.find((l) => l.id === 罩.层id);
        if (!层 || !层.模型) continue;
        const 信息 = 取模型信息(层.模型);
        键 += '|' + 层.id + ':' + 信息.编号 + ':' + 信息.版本 + ':' + JSON.stringify(层.摆位);
      }
      if (键 !== 面面积缓存.键) {
        let 总 = 0;
        for (const 罩 of 面遮罩们) 总 += 遮罩球面面积(罩);
        面面积缓存.键 = 键;
        面面积缓存.值 = 总 > 0 ? 总 : null;
      }
      return 面面积缓存.值;
    }
    const 面层们 = 多选.size > 1
      ? 图层表.filter((l) => 多选.has(l.id) && 是面图层(l))
      : (是面图层(选中层) ? [选中层] : []);
    if (!面层们.length) return null;
    let 键 = 'L|' + 半径;
    for (const 层 of 面层们) {
      const 信息 = 取模型信息(层.模型);
      键 += '|' + 层.id + ':' + 信息.编号 + ':' + 信息.版本 + ':' + JSON.stringify(层.摆位) + ':' + 层.模型.环.length;
    }
    if (键 !== 面面积缓存.键) {
      let 总 = 0;
      for (const 层 of 面层们) 总 += 面层球面面积(层);
      面面积缓存.键 = 键;
      面面积缓存.值 = 总 > 0 ? 总 : null;
    }
    return 面面积缓存.值;
  }

  /* ══ 底图（2:1 等距世界图，跟着投影变形）════════════════ */
  // 网格：经度、纬度各每 2° 一格；每格在屏幕上投成四边形，用两个三角形贴一块世界图。
  // 六种投影共用这一份代码（逐像素反算就得为每种投影各写一遍）。

  // 球面专用：单位球顶点 + 纹理坐标只上传一次；旋转/缩放/平移都由 uniform 完成。
  function 球矩阵列序() {
    const M = 球矩阵();
    return new Float32Array([
      M[0][0], M[1][0], M[2][0],
      M[0][1], M[1][1], M[2][1],
      M[0][2], M[1][2], M[2][2],
    ]);
  }

  function 建球底图网格(列数, 经步, 纬步, 行数) {
    const 项们 = (window.底图.项列表 ? window.底图.项列表() : []).filter((it) => it.有图);
    for (const 项 of 项们) {
      const 块 = window.底图.分块(列数, 行数, 项.id);
      for (let k = 0; k < 块.length; k++) {
        const i0 = 块[k].i0, i1 = 块[k].i1, j0 = 块[k].j0, j1 = 块[k].j1;
        const 宽格 = i1 - i0, 高格 = j1 - j0;
        const 顶点 = [], 索引 = [];
        for (let j = j0; j <= j1; j++) {
          const 纬 = 90 - j * 纬步;
          for (let i = i0; i <= i1; i++) {
            const 经 = -180 + i * 经步;
            const v = K.向量(经, 纬);
            顶点.push(v[0], v[1], v[2], 宽格 ? (i - i0) / 宽格 : 0, 高格 ? (j - j0) / 高格 : 0);
          }
        }
        const 行宽 = 宽格 + 1;
        for (let j = 0; j < 高格; j++) {
          for (let i = 0; i < 宽格; i++) {
            const a = j * 行宽 + i, b = a + 1, c = (j + 1) * 行宽 + i, e = c + 1;
            索引.push(a, c, b, b, c, e);
          }
        }
        window.底图.设球网格(k, 顶点, 索引, 项.id);
      }
    }
  }

  // 底图始终按自身透明度绘制，不乘洋葱皮系数：洋葱皮只作用于矢量图层。
  function 画底图(宽, 高) {
    if (!window.底图) return;
    const 项们 = (window.底图.项列表 ? window.底图.项列表() : []).filter((it) => it.可见 && it.有图);
    // 没有可见底图时也要走一次 底图.画()：它会先清空 GL 画布，
    // 否则上一帧的底图留在屏幕上，看起来像「眼睛按钮无效」（只有一张底图时必现）。
    if (!项们.length) {
      if (投影项.球 && !禁用GPU底图) window.底图.画球(球矩阵列序(), 球基准() * 视图.倍率, 宽 / 2, 高 / 2, 宽, 高, 视图.转角 || 0);
      else window.底图.画(宽, 高);
      return;
    }
    const 经步 = 2, 纬步 = 2;
    const 列数 = 360 / 经步 + 1, 行数 = 180 / 纬步 + 1;   // 经度绕一圈 360°，纬度只到 180°
    if (投影项.球 && !禁用GPU底图) {
      const 签 = 列数 + '/' + 行数 + ':' + 项们.map((it) => it.id + 'x' + it.图宽 + 'x' + it.图高 + 'x' + (it.代 || 0)).join(',');
      if (签 !== 球底图签) {
        建球底图网格(列数, 经步, 纬步, 行数);
        球底图签 = 签;
      }
      window.底图.画球(球矩阵列序(), 球基准() * 视图.倍率, 宽 / 2, 高 / 2, 宽, 高, 视图.转角 || 0);
      return;
    }
    // 平面底图的网格拓扑和位置只在视图/尺寸/可见底图变化时重算；
    // 球面已有 `球底图签`，这里补平面对应的缓存。
    if (!投影项.球) {
      const 投移 = 投影.translate();
      const 签 = [
        投影项.名, 视图.经度, 视图.纬度, 视图.倍率, 视图.转角 || 0,
        宽, 高, 列数, 行数, 投影代,
        // 最终投影比例/平移也要进签名：仅靠视图字段无法发现
        // “字段没变、但投影对象已换成另一个比例”的过渡帧。
        投影.scale(), 投移[0], 投移[1],
        项们.map((it) => it.id + 'x' + it.图宽 + 'x' + it.图高 + 'x' + (it.代 || 0)).join(','),
      ].join('|');
      if (签 === 平面底图签) {
        window.底图.画(宽, 高);
        return;
      }
      平面底图签 = 签;
    }
    const 心经纬 = 投影项.球 ? K.经纬(球心方向()) : null;
    const 屏幕 = new Array(列数 * 行数);
    const 可见 = new Uint8Array(列数 * 行数);
    for (let j = 0; j < 行数; j++) {
      const 纬 = 90 - j * 纬步;
      for (let i = 0; i < 列数; i++) {
        const 经 = -180 + i * 经步;
        const 号 = j * 列数 + i;
        // 地球仪：只画正面（背面被球自己挡住）
        if (心经纬 && K.角距(心经纬, [经, 纬]) > 90) continue;
        const 屏 = 投影(投([经, 纬]));
        if (!屏 || !isFinite(屏[0]) || !isFinite(屏[1])) continue;
        屏幕[号] = 屏;
        可见[号] = 1;
      }
    }
    // 拓扑只由格点可见性、网格尺寸和块边界决定；与屏幕位置无关。
    let 可见签 = 2166136261 ^ (列数 * 31 + 行数);
    for (let i = 0; i < 可见.length; i++) 可见签 = Math.imul(可见签 ^ 可见[i], 16777619);
    可见签 = 可见签 >>> 0;

    /*
      大图分块：每块的列/行区间由 底图.分块() 给出（块边界落在格线上），
      这里只为该块生成网格，uv 用块内 0..1 的局部坐标，着色器再乘上块的 uv 变换。
      相邻块既不重叠也不留缝，格点也不会被切开。
    */
    for (const 项 of 项们) {
    const 块 = window.底图.分块(列数, 行数, 项.id);
    for (let k = 0; k < 块.length; k++) {
      const i0 = 块[k].i0, i1 = 块[k].i1, j0 = 块[k].j0, j1 = 块[k].j1;
      const 宽格 = i1 - i0, 高格 = j1 - j0;
      const 序 = new Int32Array((宽格 + 1) * (高格 + 1)).fill(-1);
      const 顶点 = [], 索引 = [];
      for (let j = j0; j <= j1; j++) {
        for (let i = i0; i <= i1; i++) {
          const 号 = j * 列数 + i;
          if (!可见[号]) continue;
          序[(j - j0) * (宽格 + 1) + (i - i0)] = 顶点.length / 4;
          顶点.push(
            屏幕[号][0], 屏幕[号][1],
            宽格 ? (i - i0) / 宽格 : 0,
            高格 ? (j - j0) / 高格 : 0,
          );
        }
      }
      for (let j = 0; j < 高格; j++) {
        for (let i = 0; i < 宽格; i++) {
          const a = 序[j * (宽格 + 1) + i], b = 序[j * (宽格 + 1) + i + 1];
          const c = 序[(j + 1) * (宽格 + 1) + i], e = 序[(j + 1) * (宽格 + 1) + i + 1];
          if (a < 0 || b < 0 || c < 0 || e < 0) continue;   // 跨地平线的格子整块跳过
          索引.push(a, c, b, b, c, e);
        }
      }
      const 拓扑签 = 列数 + 'x' + 行数 + ':' + i0 + ',' + i1 + ',' + j0 + ',' + j1 + ':' + 可见签;
      window.底图.设网格(k, 顶点, 索引, 项.id, 拓扑签);
    }
    }
    window.底图.画(宽, 高);
  }

  // 空态：只要已经有轮廓或底图，就不该再压着提示文字
  function 刷空态() {
    // 每次都重新取节点：早先缓存过一个失效的引用，导致提示文字关不掉
    const 空 = document.getElementById('空态') || 空态;
    if (!空) return;
    const 有东西 = !!(图层表.length || 测距点们.length
      || (window.底图 && window.底图.有图 && window.底图.有图()));
    空.style.display = 有东西 ? 'none' : '';
    if (!有东西) 空.textContent = '点右下角「+」载入轮廓或底图 · 空白处拖动平移 · 滚轮缩放';
  }

  // 不用 alert：无头浏览器里 alert 会把整页 JS 卡住
  function 错误提示(文) {
    console.error(文);
    if (空态) { 空态.hidden = false; 空态.textContent = 文; }
  }

  // 文件名去目录、去查询串、去最后一个扩展名；没有名字时返回空串，由调用方兜底。
  function 去扩展名(名) {
    const 末 = String(名 || '').split(/[\\/]/).pop().split(/[?#]/)[0];
    return 末.replace(/\.[^.]+$/, '').trim();
  }

  async function 载入底图源(source) {
    if (!window.底图) return;
    try {
      if (!window.底图.初始化(底图画布)) { 错误提示('这个浏览器拿不到 WebGL，底图功能不可用。'); return; }
      const 图 = source instanceof Blob ? source : await (await fetch(source)).blob();
      let 序号 = (window.底图.项列表 ? window.底图.项列表().length : 0) + 1;
      const 有 = new Set((window.底图.项列表 ? window.底图.项列表() : []).map((x) => x.名));
      // 底图也用源文件名（不含扩展名）当图层名；同名时加序号，避免两张底图重名
      const 基名 = 去扩展名(source instanceof Blob ? (source.name || '') : source) || ('底图 ' + 序号);
      let 名 = 基名, 同名序 = 2;
      while (有.has(名)) 名 = 基名 + ' ' + 同名序++;
      const id = window.底图.新建(名);
      window.底图.选取(id);
      自动选底图 = true;   // 刚导入的底图要被刷图层列表选中，清空选中后的标志在这里复位
      const r = await window.底图.设图(图, id);
      await 库写('底图:' + id, 图);
      await 库写('底图栈', window.底图.项列表().map((it) => ({ id: it.id, 名: it.名, 透明: it.透明度, 明度: it.明度, 可见: it.可见 })));
      底图层.可见 = true;
      应用底图属性();
      刷图层列表();
      画(); 刷空态();
      刷诊断();
      console.log('底图已载入', r.宽 + '×' + r.高);
      return id;
    } catch (err) {
      错误提示('底图载入失败：' + err.message);
      return null;
    }
  }

  /* ══ 交互 ══════════════════════════════════════════════ */
  /* ══ 命中判定 ══════════════════════════════════════════ */

  function 点到线段(px, py, ax, ay, bx, by) {
    const dx = bx - ax, dy = by - ay;
    const 长2 = dx * dx + dy * dy;
    let t = 长2 ? ((px - ax) * dx + (py - ay) * dy) / 长2 : 0;
    t = Math.max(0, Math.min(1, t));
    return Math.hypot(px - (ax + t * dx), py - (ay + t * dy));
  }

  function 在多边形内(px, py, 点) {
    let 内 = false;
    for (let i = 0, j = 点.length - 1; i < 点.length; j = i++) {
      const [xi, yi] = 点[i], [xj, yj] = 点[j];
      if ((yi > py) !== (yj > py) && px < ((xj - xi) * (py - yi)) / (yj - yi) + xi) 内 = !内;
    }
    return 内;
  }

  // 旋转吸附到「步长」的整数倍，并把结果规范到 (-180, 180]
  function 吸附角(角, 步) {
    const 吸附 = Math.round(角 / 步) * 步;
    const 规范 = ((吸附 % 360) + 540) % 360 - 180;
    return 规范 === -180 ? 180 : 规范;
  }

  function 工具基础光标(名) {
    if (名 === '顶点' || 名 === '绘制' || 名 === '地点' || 名 === '测距') return 'crosshair';
    if (名 === '线') return 'pointer';
    if (名 === '面') return 'copy';
    if (名 === '擦除') return 'none';
    return null;
  }

  function 设光标(值) {
    if (!画布 || !值) return;
    if (画布.style.cursor !== 值) 画布.style.cursor = 值;
  }

  // 纯函数：只读状态，不做命中/重建。真正的命中由 执行悬停 在后台算好。
  function 地形光标值() {
    if (地形点拖拽) return 'grabbing';
    if (地形高度拖拽) return 'ns-resize';
    if (拖拽) return 'grabbing';
    if (空格按下) return 'grab';
    if (地形工具 === '无') return 地形悬停点 ? 'move' : 'grab';
    return 'crosshair';
  }

  function 取光标(px, py, 按Shift) {
    if (地形模式) return 地形光标值();
    if (工具 === '面' && 面拖拽) return 'crosshair';
    const 基础 = 工具基础光标(工具);
    if (基础) return 基础;
    if (工具 !== '选择') return 'grab';
    if (拖拽) {
      if (拖拽.型 === '摆' || 拖拽.型 === '多摆' || 拖拽.型 === '点' || 拖拽.型 === '地名') return 'move';
      if (拖拽.型 === '旋' || 拖拽.型 === '旋柄') return 'alias';
      if (拖拽.型 === '缩放') return 'nwse-resize';
      return 'grabbing';
    }
    if (空格按下) return 'grab';
    if (手柄) {
      if (距点(px, py, 手柄.旋点) <= 10) return 'alias';
      for (let i = 0; i < 手柄.角点.length; i++) {
        if (距点(px, py, 手柄.角点[i]) <= 8) return i % 2 === 0 ? 'nwse-resize' : 'nesw-resize';
      }
    }
    if (Date.now() < 滚轮活跃到) return 'grab';
    if (悬停.有效 && Math.hypot(px - 悬停.px, py - 悬停.py) <= 1.5) {
      return 悬停.有 ? (按Shift ? 'crosshair' : 'move') : 'grab';
    }
    return 'grab';
  }

  function 更新光标() {
    if (!画布) return;
    if (地形模式) {
      设光标(地形光标值());
      return;
    }
    if (!上次指针) { 设光标(工具基础光标(工具) || 'grab'); return; }
    设光标(取光标(上次指针[0], 上次指针[1], 上次Shift));
  }

  function 重置悬停() {
    const 旧地名 = 悬停.地名;
    if (悬停.定时) clearTimeout(悬停.定时);
    悬停.定时 = 0;
    悬停.待 = null;
    悬停.有效 = false;
    悬停.签 = '';
    悬停.地名 = null;
    return !!旧地名;
  }

  function 排悬停(px, py, 按Shift) {
    if (工具 !== '选择') return;
    悬停.待 = { px, py, 按Shift: !!按Shift };
    if (悬停.定时) return;
    const 等 = Math.max(0, 80 - (performance.now() - 悬停.时));
    悬停.定时 = setTimeout(执行悬停, 等);
  }

  // 80ms 只是合并窗口，不是“位置缓存”：停住时尾随补算，移动后不会一直沿用旧结果。
  function 执行悬停内部() {
    悬停.定时 = 0;
    const 待 = 悬停.待;
    悬停.待 = null;
    if (!待) return;
    if (工具 !== '选择') { 更新光标(); return; }
    if (拖拽 || Date.now() < 滚轮活跃到) {
      悬停.待 = 待;
      悬停.定时 = setTimeout(执行悬停, 120);
      return;
    }
    // 地名文字可能伸出图层 bbox，先单独查一次；其余图形仍用 bbox 预筛。
    const 地名命中 = 找地名(待.px, 待.py);
    const 旧悬停地名 = 悬停.地名;
    const 地名变 = (!!旧悬停地名 !== !!地名命中)
      || (旧悬停地名 && 地名命中 && (旧悬停地名.层 !== 地名命中.层 || 旧悬停地名.地 !== 地名命中.地));
    if (地名变) {
      悬停.地名 = 地名命中 || null;
      画();
    }
    if (!地名命中 && !指针在任一层屏幕框内(待.px, 待.py)) {
      悬停.有效 = true; 悬停.有 = false;
      悬停.px = 待.px; 悬停.py = 待.py; 悬停.时 = performance.now();
      更新光标();
      return;
    }
    const 签 = 当前命中签();
    if (屏幕形状脏 || 屏幕形状签 !== 签) {
      if (performance.now() - 上次命中重建 < 120) {
        悬停.待 = 待;
        悬停.定时 = setTimeout(执行悬停, 120);
        return;
      }
      重建屏幕形状();
      上次命中重建 = performance.now();
      命中重建数++;
    }
    const 有 = !!地名命中 || !!在图形上(待.px, 待.py, false);
    悬停.有效 = true; 悬停.有 = 有;
    悬停.px = 待.px; 悬停.py = 待.py; 悬停.签 = 签;
    悬停.时 = performance.now();
    更新光标();
  }

  function 距点(px, py, 点) {
    return Math.hypot(px - 点[0], py - 点[1]);
  }

  // GPU 模式不再每帧把所有链投影到屏幕；只在点击/悬停命中时才重建。
  function 重建屏幕形状内部() {
    const 旧模 = 模型, 旧参 = 参数;
    屏幕形状 = [];
    const [快宽, 快高] = 尺寸();
    // 球面 GPU 线有缓存的单位球向量：直接做与顶点着色器同源的矩阵/滚转/缩放，
    // 不再 加密链→弯点→贴球面→d3 投影。冷点击成本从 O(几十万点三角运算) 降到一次
    // 简单的浮点循环；平面/CPU 路径仍走原来的 平面到屏幕。
    const 快M = (投影项.球 && !禁用GPU底图) ? 球矩阵() : null;
    const 快缩 = 球基准() * 视图.倍率;
    const 快转 = (视图.转角 || 0) * Math.PI / 180;
    const 快cos = Math.cos(快转), 快sin = Math.sin(快转);
    const 平签 = (!快M && !投影项.球) ? 平面视图签() : '';
    // 这里收到的是「模型坐标」，必须走 平面到屏幕，不能用 投/投影——
    // 后者把模型坐标当成经纬度，所有层会叠在同一个位置，画布点击永远命中同一层。
    const 到屏 = (点) => {
      const p = 平面到屏幕(点);
      return p && isFinite(p[0]) && isFinite(p[1]) ? p : null;
    };
    for (const 层 of 图层表) {
      if (!层.可见) continue;
      模型 = 层.模型;
      参数 = 层.摆位;
      if (是图模型(模型)) {
        const 宽 = 模型.元.宽, 高 = 模型.元.高;
        if (!(宽 > 0) || !(高 > 0)) continue;
        const 列 = 8, 行 = 8, 边 = [];
        const 推 = (i, j) => {
          const p = 平面到屏幕([-宽 / 2 + 宽 * i / 列, -高 / 2 + 高 * j / 行]);
          if (p && isFinite(p[0]) && isFinite(p[1])) 边.push(p);
        };
        for (let i = 0; i <= 列; i++) 推(i, 0);
        for (let j = 1; j <= 行; j++) 推(列, j);
        for (let i = 列 - 1; i >= 0; i--) 推(i, 行);
        for (let j = 行 - 1; j >= 1; j--) 推(0, j);
        if (边.length >= 3) 屏幕形状.push({ 层: 层.id, 闭合: true, 点: 边 });
        continue;
      }
      if (快M) {
        const 快项 = 命中缓存.get(模型);
        if (快项) {
          const 键 = 命中键(模型, 参数);
          if (快项.键.length === 键.length && 快项.键.every((v, i) => v === 键[i])) {
            for (const 链 of 快项.链们) {
              const 点们 = 链.点, 屏 = [];
              let 可见 = true;
              for (let i = 0; i < 点们.length; i += 3) {
                const x = 点们[i], y = 点们[i + 1], z = 点们[i + 2];
                const px = 快M[0][0] * x + 快M[0][1] * y + 快M[0][2] * z;
                if (px <= 0) { 可见 = false; break; }
                const py = 快M[1][0] * x + 快M[1][1] * y + 快M[1][2] * z;
                const pz = 快M[2][0] * x + 快M[2][1] * y + 快M[2][2] * z;
                const qx = py, qy = -pz;
                const rx = qx * 快cos + qy * 快sin;
                const ry = qy * 快cos - qx * 快sin;
                屏.push([rx * 快缩 + 快宽 / 2, ry * 快缩 + 快高 / 2]);
              }
              if (可见 && 屏.length >= (链.闭合 ? 3 : 2)) {
                屏幕形状.push({ 层: 层.id, 闭合: 链.闭合, 点: 屏 });
              }
            }
            continue;
          }
        }
      }
      // 平面绘制已经把链的完整屏幕点算进 `平面屏缓存`。悬停/点击重建直接复用，
      // 不再对每个环重新 加密链→d3 投影；只有缓存未命中或非有限点才走下面的通用路径。
      if (平签 && !禁用命中屏缓存) {
        const 线 = 线数据(层);
        const 映射 = 线 && 线.链缓存 && 线.链缓存.映射;
        if (映射) {
          const 形状们 = [];
          let 成 = true;
          for (const 链 of 模型.环) {
            if (链.length < 3) continue;
            const 记 = 取平面链屏(链, 映射.get(链), true, 平签);
            if (!记 || !记.全屏 || 记.全屏.length < 3) { 成 = false; break; }
            const 形 = { 层: 层.id, 闭合: true, 点: 记.全屏 };
            const 球环 = 球面命中环(层, 链);
            if (球环) 形.球环 = 球环;
            形状们.push(形);
          }
          if (成) for (const 链 of 模型.开线) {
            if (链.length < 2) continue;
            const 记 = 取平面链屏(链, 映射.get(链), false, 平签);
            if (!记 || !记.全屏 || 记.全屏.length < 2) { 成 = false; break; }
            形状们.push({ 层: 层.id, 闭合: false, 点: 记.全屏 });
          }
          if (成) {
            for (const 形 of 形状们) 屏幕形状.push(形);
            continue;
          }
        }
      }
      for (const 链 of 模型.环) {
        if (链.length < 3) continue;
        const 屏 = 加密链(链, true).map(到屏);
        if (屏.length >= 3 && !屏.some((q) => !q)) {
          const 形 = { 层: 层.id, 闭合: true, 点: 屏 };
          const 球环 = 球面命中环(层, 链);
          if (球环) 形.球环 = 球环;
          屏幕形状.push(形);
        }
      }
      for (const 链 of 模型.开线) {
        if (链.length < 2) continue;
        const 屏 = 加密链(链, false).map(到屏);
        if (屏.length >= 2 && !屏.some((q) => !q)) 屏幕形状.push({ 层: 层.id, 闭合: false, 点: 屏 });
      }
    }
    模型 = 旧模; 参数 = 旧参;
    屏幕形状签 = 当前命中签();
    屏幕形状脏 = false;
  }

  // 命中形状的签名：视图 + 每个可见层的模型编号/几何版本/摆位/元尺寸/弯框。
  // 只改倍率也算变化；是否重建由调用方决定（hover 可以跳过，pointerdown 才重建）。
  function 当前命中签() {
    const 部分 = [
      投影项.名, 视图.经度, 视图.纬度, 视图.倍率, 视图.转角 || 0,
      画布.width, 画布.height, dpr, 球四元数.join(','),
    ];
    for (const 层 of 图层表) {
      if (!层.可见 || !层.模型) continue;
      const 模 = 层.模型, 摆 = 层.摆位, 信息 = 取模型信息(模);
      部分.push(层.id, 信息.编号, 信息.版本,
        摆.经度, 摆.纬度, 摆.角径, 摆.旋转, 摆.弯曲,
        模.元.宽, 模.元.高, 模.元.弯宽, 模.元.弯高);
    }
    return 部分.join('|');
  }

  // 阈值按「线宽的一半 + 手抖」取 6px；面内也算命中
  // 返回命中的图层 id（后画的在上面），没命中返回 null
  function 在图形上(px, py, 允许重建 = true) {
    const t命 = performance.now();
    let 命 = null;
    const 签 = 当前命中签();
    if (屏幕形状脏 || 屏幕形状签 !== 签) {
      if (!允许重建) { 性能计.命 += performance.now() - t命; return null; }
      重建屏幕形状();
    }
    for (let k = 屏幕形状.length - 1; k >= 0; k--) {
      const 形状 = 屏幕形状[k];
      if (!形状.层) continue;
      const 层 = 图层表.find((x) => x.id === 形状.层);
      if (!层 || !层.可见) continue;
      // 跨缝/含极点的环在屏幕上可能被接缝假弦闭合，改用球面 contains。
      if (形状.球环) {
        const 经纬 = 反投([px, py]);
        if (经纬 && d3.geoContains({ type: 'Polygon', coordinates: [形状.球环] }, 经纬)) {
          命 = 形状.层;
          break;
        }
        continue;
      }
      if (形状.闭合 && 在多边形内(px, py, 形状.点)) { 命 = 形状.层; break; }
      for (let i = 1; i < 形状.点.length; i++) {
        const a = 形状.点[i - 1], b = 形状.点[i];
        if (点到线段(px, py, a[0], a[1], b[0], b[1]) <= 6) { 命 = 形状.层; break; }
      }
      if (命) break;
    }
    性能计.命 += performance.now() - t命;
    return 命;
  }

  // 粗略的图层屏幕包围盒：把模型 bbox 的四条边采样后投影。用于 pointerdown
  // 预筛和整层视口裁剪——框外原先也必然不会命中/显示，因此可以跳过。
  // 结果按「视图 + 层几何/摆位」缓存：高倍率绘制时每帧只需重算正在编辑的那一层，
  // 其余几十层不再每帧重复做一百多次弯点/贴球面/投影。
  const 层框缓存 = new WeakMap();
  function 层屏幕框内部(层) {
    if (!层 || !层.模型) return null;
    const 信息 = 取模型信息(层.模型), 摆 = 层.摆位 || {};
    const 键 = [
      投影项.名, 视图.经度, 视图.纬度, 视图.倍率, 视图.转角 || 0,
      画布.width, 画布.height, dpr, 球四元数.join(','),
      信息.编号, 信息.版本,
      摆.经度, 摆.纬度, 摆.角径, 摆.旋转, 摆.弯曲,
      层.模型.元.宽, 层.模型.元.高, 层.模型.元.弯宽, 层.模型.元.弯高,
    ].join('|');
    const 旧 = 层框缓存.get(层);
    if (旧 && 旧.键 === 键) return 旧.框;

    const 旧模 = 模型, 旧参 = 参数;
    模型 = 层.模型; 参数 = 层.摆位;
    let 盒 = null;
    if (是图模型(层.模型)) {
      const 宽 = Number(层.模型.元.宽) || 0, 高 = Number(层.模型.元.高) || 0;
      if (宽 > 0 && 高 > 0) 盒 = [-宽 / 2, -高 / 2, 宽 / 2, 高 / 2];
    } else {
      盒 = 模型框(层.模型);
    }
    // 模型框只统计环/开线；只有地名的层（国家名独立一层）和伸出几何框的注记
    // 也要算进包围盒，否则高倍率整层裁剪会把屏幕里的文字一起跳掉。
    const 收模型点 = (p) => {
      if (!Array.isArray(p) || !isFinite(p[0]) || !isFinite(p[1])) return;
      if (!盒) 盒 = [p[0], p[1], p[0], p[1]];
      else {
        if (p[0] < 盒[0]) 盒[0] = p[0];
        if (p[1] < 盒[1]) 盒[1] = p[1];
        if (p[0] > 盒[2]) 盒[2] = p[0];
        if (p[1] > 盒[3]) 盒[3] = p[1];
      }
    };
    for (const p of (层.模型.注记 || [])) 收模型点(p);
    for (const d of (层.模型.地名 || [])) 收模型点(d && d.点);

    let x0 = Infinity, y0 = Infinity, x1 = -Infinity, y1 = -Infinity;
    if (盒) {
      const 收 = (u, v) => {
        const p = 平面到屏幕([u, v]);
        if (!p || !isFinite(p[0]) || !isFinite(p[1])) return;
        if (p[0] < x0) x0 = p[0];
        if (p[1] < y0) y0 = p[1];
        if (p[0] > x1) x1 = p[0];
        if (p[1] > y1) y1 = p[1];
      };
      const [a, b, c, d] = 盒;
      const N = 32;
      for (let i = 0; i <= N; i++) {
        const t = i / N;
        收(a + (c - a) * t, b);
        收(a + (c - a) * t, d);
        收(a, b + (d - b) * t);
        收(c, b + (d - b) * t);
      }
      // 地名/注记可能落在几何包围盒内部，边界采样已经覆盖；上面的模型框扩边
      // 只处理伸出框外的点。这里无需再逐点投影文字。
    }
    模型 = 旧模; 参数 = 旧参;
    const 框 = isFinite(x0) ? [x0, y0, x1, y1] : null;
    层框缓存.set(层, { 键, 框 });
    return 框;
  }

  // 大层空间分块：模型空间 4x4 网格。面组/线链按自身 bbox 放进可能相交的格子，
  // 绘制时只收集与视口相交格子里的项；每项只提交一次，保持原有层序。
  const 分块缓存 = new WeakMap();
  const 分块N = 4;
  const 分块阈值 = 32;

  function 分块屏幕框(层, 盒) {
    if (!盒 || !层 || !层.模型) return null;
    const 旧模 = 模型, 旧参 = 参数;
    模型 = 层.模型; 参数 = 层.摆位;
    let x0 = Infinity, y0 = Infinity, x1 = -Infinity, y1 = -Infinity;
    const [a, b, c, d] = 盒;
    const N = 4;
    for (let i = 0; i <= N; i++) {
      for (let j = 0; j <= N; j++) {
        const p = 平面到屏幕([a + (c - a) * i / N, b + (d - b) * j / N]);
        if (!p || !isFinite(p[0]) || !isFinite(p[1])) continue;
        if (p[0] < x0) x0 = p[0]; if (p[1] < y0) y0 = p[1];
        if (p[0] > x1) x1 = p[0]; if (p[1] > y1) y1 = p[1];
      }
    }
    模型 = 旧模; 参数 = 旧参;
    return isFinite(x0) ? [x0, y0, x1, y1] : null;
  }

  function 空间索引(层, 类型) {
    if (!层 || !层.模型) return null;
    const 模 = 层.模型, 信息 = 取模型信息(模);
    const 旧包 = 分块缓存.get(层);
    if (旧包 && 旧包.编号 === 信息.编号 && 旧包.版本 === 信息.版本 && 旧包[类型]) return 旧包[类型];
    const 模框 = 模型框(模);
    if (!模框) return null;
    let 项们 = null;
    if (类型 === '面') {
      if (!(模.填充 && 模.环.length)) return null;
      const 数据 = 面数据(层);
      if (!数据 || 数据.失败 || !数据.组框们 || 数据.组框们.length < 分块阈值) return null;
      项们 = 数据.组框们.map((框, 号) => ({ 框, 号 }));
    } else {
      if (!(模.环.length + 模.开线.length)) return null;
      const 数据 = 线数据(层);
      if (!数据 || !数据.链段们) return null;
      项们 = 数据.链段们.filter((x) => x.数 > 0 && x.框);
      if (项们.length < 分块阈值) return null;
    }
    const [minx, miny, maxx, maxy] = 模框;
    const sx = Math.max(1e-9, maxx - minx), sy = Math.max(1e-9, maxy - miny);
    const 块表 = new Array(分块N * 分块N);
    for (const 项 of 项们) {
      const b = 项.框;
      if (!b) continue;
      const cx0 = Math.max(0, Math.min(分块N - 1, Math.floor((b[0] - minx) / sx * 分块N)));
      const cx1 = Math.max(0, Math.min(分块N - 1, Math.floor((b[2] - minx) / sx * 分块N)));
      const cy0 = Math.max(0, Math.min(分块N - 1, Math.floor((b[1] - miny) / sy * 分块N)));
      const cy1 = Math.max(0, Math.min(分块N - 1, Math.floor((b[3] - miny) / sy * 分块N)));
      for (let cy = cy0; cy <= cy1; cy++) {
        for (let cx = cx0; cx <= cx1; cx++) {
          const k = cy * 分块N + cx;
          if (!块表[k]) 块表[k] = { 框: [minx + sx * cx / 分块N, miny + sy * cy / 分块N, minx + sx * (cx + 1) / 分块N, miny + sy * (cy + 1) / 分块N], 项: [] };
          块表[k].项.push(项);
        }
      }
    }
    const 块们 = 块表.filter(Boolean);
    if (!块们.length) return null;
    const 总段 = 类型 === '线' ? 项们.reduce((s, x) => s + x.数, 0) : 0;
    const 索引 = { 块们, 总项: 项们.length, 总段 };
    const 包 = (旧包 && 旧包.编号 === 信息.编号 && 旧包.版本 === 信息.版本) ? 旧包 : { 编号: 信息.编号, 版本: 信息.版本 };
    包[类型] = 索引; 分块缓存.set(层, 包);
    return 索引;
  }

  function 分块可见项(层, 宽, 高) {
    if (禁用分块 || 禁用层裁剪 || 视图.倍率 < 8 || !投影项.球 || !层 || !层.模型) return null;
    const 结果 = {};
    if (!禁用GPU底图 && window.面 && window.面.可用 && 层.模型.填充 && 层.模型.环.length) {
      const 索 = 空间索引(层, '面');
      if (索) {
        const 见 = new Set();
        for (const 块 of 索.块们) {
          const 框 = 分块屏幕框(层, 块.框);
          if (!框 || 框[2] < -24 || 框[0] > 宽 + 24 || 框[3] < -24 || 框[1] > 高 + 24) continue;
          for (const 项 of 块.项) 见.add(项.号);
        }
        if (见.size && 见.size < 索.总项) 结果.面组号们 = Array.from(见).sort((a, b) => a - b);
      }
    }
    if (!禁用GPU底图 && window.矢量 && window.矢量.可用 && (层.模型.环.length + 层.模型.开线.length)) {
      const 索 = 空间索引(层, '线');
      if (索) {
        const 见 = new Set();
        for (const 块 of 索.块们) {
          const 框 = 分块屏幕框(层, 块.框);
          if (!框 || 框[2] < -24 || 框[0] > 宽 + 24 || 框[3] < -24 || 框[1] > 高 + 24) continue;
          for (const 项 of 块.项) 见.add(项);
        }
        if (见.size && 见.size < 索.总项) {
          const 范围 = Array.from(见).map((x) => ({ 起: x.起, 数: x.数 })).sort((a, b) => a.起 - b.起);
          const 合 = [];
          for (const r of 范围) {
            const 末 = 合[合.length - 1];
            if (末 && r.起 <= 末.起 + 末.数) 末.数 = Math.max(末.数, r.起 + r.数 - 末.起);
            else 合.push(r);
          }
          if (合.length !== 1 || 合[0].起 !== 0 || 合[0].数 !== 索.总段) 结果.线范围们 = 合;
        }
      }
    }
    return (结果.面组号们 || 结果.线范围们) ? 结果 : null;
  }

  function 指针在任一层屏幕框内内部(px, py) {
    const 边 = 24;   // 覆盖手柄/旋转臂
    for (const 层 of 图层表) {
      if (!层.可见 || !层.模型) continue;
      const 框 = 层屏幕框(层);
      if (框 && px >= 框[0] - 边 && px <= 框[2] + 边 && py >= 框[1] - 边 && py <= 框[3] + 边) return true;
    }
    return false;
  }


  function 同步倍率框() {
    倍率框.value = 视图.倍率 < 10 ? 视图.倍率.toFixed(2) : 视图.倍率.toFixed(1);
    更新步长();
  }

  function 更新步长() {
    const 步 = Math.max(1e-8, 0.1 / Math.max(1e-6, 视图.倍率));
    经度框.step = String(步);
    纬度框.step = String(步);
    旋转框.step = (Math.max(1e-4, 0.3 / Math.max(1e-6, 视图.倍率))).toFixed(6);
  }

  function 取坐标(e) {
    const 框 = 画布.getBoundingClientRect();
    return [e.clientX - 框.left, e.clientY - 框.top];
  }

  function 刷指针(e) {
    const [px, py] = 取坐标(e);
    指针 = 反投([px, py]);
    刷诊断();
  }

  画布.addEventListener('dblclick', (e) => {
    if (地形模式) return;
    // 顶点工具：双击线段插入一个顶点；双击已有点不插入，避免叠出两个点
    if (工具 !== '顶点' || e.button !== 0) return;
    if (!选中层 || !模型 || 视图.倍率 < 9.999) return;
    const [px, py] = 取坐标(e);
    if (找顶点(px, py)) return;
    const 边 = 找边(px, py);
    if (!边) return;
    e.preventDefault();
    加点(边, px, py);
  });

  画布.addEventListener('contextmenu', (e) => {
    if (地形模式) {
      e.preventDefault();
      // 第 0 步框架：右键结束当前折线/多边形草稿；后续步骤再接管为顶点高程编辑。
      if (地形工具 !== '无' && 地形草稿) 地形完成草稿();
      return;
    }
    if (工具 === '测距') {
      e.preventDefault();
      清测距();
      return;
    }
    if (工具 === '顶点') {
      e.preventDefault();
      const [px, py] = 取坐标(e);
      const 点 = 找顶点(px, py);
      if (点) 删顶点(点);
      return;
    }
    if (工具 === '绘制') {
      e.preventDefault();
      const [px, py] = 取坐标(e);
      if (绘制态) { 提交绘制(false); return; }
      const 点 = 找顶点(px, py);
      if (点) { 删顶点(点); return; }
      const 边 = 找边(px, py);
      if (边) 断边(边);
      return;
    }
    if (工具 !== '线' && 工具 !== '面') return;
    e.preventDefault();
    const [px, py] = 取坐标(e);
    if (工具 === '面') {
      if (面拖拽) { 面拖拽 = null; 清套索覆盖(); }
      if (遮罩命中(px, py) >= 0) 开面遮罩色板();
      return;
    }
    if (线套索) { 线套索 = null; 清套索覆盖(); }
    const 遮 = 线遮罩命中(px, py);
    if (遮 >= 0) { 开线遮罩色板(); return; }
    // 右键未选中的线也直接选它并打开色板；用户不必先左键再右键。
    const 近 = 找线层(px, py);
    if (!近) return;
    if (!选中层 || 选中层.id !== 近.层.id) 设当前层(近.层.id, false, false);
    线遮罩们 = [{ 层id: 近.层.id, 链: 近.链 }];
    画();
    开线遮罩色板();
  });

  document.addEventListener('keydown', (e) => {
    if (弹窗开着() || 帮助开着() || 设置开着() || 快捷键录制) return;
    if (e.key === 'Escape' && 调色板 && !调色板.hidden) 关调色板();
  }, true);

  画布.addEventListener('pointerdown', (e) => {
    // 只有底图、没有任何轮廓时也要能拖动平移，所以不只看图层表。
    // 地点工具是例外：空画布上的第一下也要能建地点层。
    if (!地形模式 && !图层表.length && !(window.底图 && window.底图.有图()) && 工具 !== '地点' && 工具 !== '测距') return;
    // 点画布 = 交还焦点，否则方向键会被刚才点过的下拉框吃掉
    const 焦 = document.activeElement;
    if (焦 && 焦 !== document.body && /^(SELECT|INPUT)$/.test(焦.tagName)) 焦.blur();
    const [px, py] = 取坐标(e);
    上次指针 = [px, py]; 上次Shift = e.shiftKey;
    更新光标();
    // 命中返回层 id：点到哪层就切到哪层（和 GIMP 一样，点画布=选中那一层）
    // 鼠标中键是「只看不动」：按住中键拖 = 平移视角，绝不去碰对象
    const 中键 = e.button === 1;
    if (e.button === 2) {
      // 空闲地形模式：右键按住顶点 = 拖动高程；Ctrl+右键删除该点；Shift+右键不再绑定（避免浏览器菜单冲突）。
      if (地形模式 && 地形工具 === '无') {
        const 中 = 地形找控制点(px, py);
        if (中) {
          地形悬停点 = 中;
          e.preventDefault();
          if (e.shiftKey) return;
          if (e.ctrlKey || e.metaKey) {
            地形删除点(中, px, py);
            return;
          }
          地形开始高度拖拽(px, py, e);
          return;
        }
      }
      return;
    }
    if (中键) e.preventDefault();
    if (地形模式) {
      // 地形模式：空格/中键拖视角；L/F 工具下左键加点；空闲时左键按住所吸附的折线顶点拖动。
      if (中键 || 空格按下) {
        if (投影项.球) {
          拖拽 = { 型: '球', 起: [px, py], 起四元数: 球四元数.slice(), 起向量: 屏幕球向量(px, py) };
        } else {
          拖拽 = { 型: '平', 起: [px, py], 末: [px, py], 偏移: { x: 偏移.x, y: 偏移.y } };
        }
        更新光标();
        try { 画布.setPointerCapture(e.pointerId); } catch (错) { /* 合成事件 */ }
      } else if (e.button === 0 && 地形工具 === '无') {
        const 中 = 地形找控制点(px, py);
        if (中) {
          地形悬停点 = 中;
          e.preventDefault();
          // Shift+左键：取消该点手动高度；Ctrl+左键：在两侧相邻曲线段中点各插入一个未设高度新点。
          if (e.shiftKey) {
            地形取消点高度(中);
            更新地形悬停(px, py);
            更新光标();
            return;
          }
          if (e.ctrlKey || e.metaKey) {
            地形插入邻段中点(中, px, py);
            return;
          }
          地形开始点拖拽(px, py, e);
          return;
        }
        更新地形悬停(px, py);
      } else if (e.button === 0 && 地形工具 === '擦') {
        地形擦除开始(px, py, e);
      } else if (e.button === 0 && 地形工具 !== '无') {
        地形添点(px, py);
      } else {
        更新地形悬停(px, py);
      }
      e.preventDefault();
      return;
    }
    // 地点模式：左键落一个地名点。其他按钮/空格保留平移行为。
    if (工具 === '地点' && e.button === 0 && !空格按下) {
      e.preventDefault();
      void 新建地点(px, py).catch((错) => 错误提示('新建地点失败：' + 错.message));
      return;
    }
    // 测距模式：左键打点；中键/空格仍保留平移，滚轮缩放
    if (工具 === '测距' && e.button === 0 && !空格按下) {
      e.preventDefault();
      加测距点(px, py);
      return;
    }
    // 顶点模式：先看点，点中就直接拖，不再走「选中整层 / 拖对象」
    // 线模式：左键点线 = 选中/取消那一条；空白处拖动 = 套索选整条线；点空白 = 清空。
    // 线工具不再支持按住线拖动线段；视角只能用中键。
    if (工具 === '线' && !中键) {
      e.preventDefault();
      const 遮 = 线遮罩命中(px, py);
      if (遮 >= 0) {
        if (e.ctrlKey || e.metaKey) {
          线遮罩们.splice(遮, 1);
          画();
          return;
        }
        const 罩 = 线遮罩们[遮];
        // 让当前层跟着被点的线走，切工具后不会“层还在但对象没选中”。
        if (罩 && (!选中层 || 选中层.id !== 罩.层id)) 设当前层(罩.层id, false, false);
        // 保留原来的单击语义：单选再点取消；多选收成点中的这一条。
        // 拖动不再移动线，只改变选中状态。
        线遮罩们 = 线遮罩们.length === 1 ? [] : [罩];
        画();
        return;
      }
      const 近 = 找线层(px, py);
      if (!近) {
        // 空白处按下先记录起点；移动超过阈值才真正进入套索。
        // 没移动就松开仍按旧行为当作“点空白清空线选中”。
        线套索 = {
          起点: [px, py],
          点们: [[px, py]],
          加选: !!(e.ctrlKey || e.metaKey),
          拖动: false,
          色: 取当前遮罩色(),
        };
        清套索覆盖();
        try { 画布.setPointerCapture(e.pointerId); } catch (错) { /* 合成事件 */ }
        return;
      }
      if (e.ctrlKey || e.metaKey) {
        线遮罩们.push({ 层id: 近.层.id, 链: 近.链 });
        画();
        return;
      }
      if (!选中层 || 选中层.id !== 近.层.id) 设当前层(近.层.id, false, false);
      线遮罩们 = [{ 层id: 近.层.id, 链: 近.链 }];
      画();
      return;
    }

    // 擦除模式：左键按下即擦，圆圈跟着指针走
    if (工具 === '擦除' && e.button === 0 && !空格按下) {
      擦按下 = true;
      擦需收紧 = false;
      // 新的一笔必须重建屏幕坐标缓存：上一次拖动后模型可能已经变化。
      擦屏缓存 = new WeakMap();
      擦路径 = [[px, py]];
      // 整段擦除只压一次历史；不要在每个 pointermove 里 300ms 一次快照。
      if (模型) 记历史();
      擦除指针 = [px, py];
      擦一遍();
      e.preventDefault();
      return;
    }

    // 绘制模式：左键放点；点回起点或再点一次末点闭合成环，右键收成开线
    if (工具 === '绘制' && e.button === 0 && !空格按下) {
      if (绘制态) 重绑绘制态();
      const 近 = 找绘制点(px, py, false);   // 已完成的线/孤立点
      if (绘制态) {
        const 自 = 找绘制点(px, py, true);
        const 起 = 绘制态.链[0];
        if (自 && 自.注记) {
          // 正画着线时点中孤立点：把它作为终点，收成开线。
          const 目 = [自.点[0], 自.点[1]];
          const 末 = 绘制态.链[绘制态.链.length - 1];
          if (!末 || Math.hypot(末[0] - 目[0], 末[1] - 目[1]) > 1e-9) 绘制态.链.push(目);
          if (绘制态.链.length >= 2) 提交绘制(false);
          else { 记历史合并('绘制'); 画(); }
        } else if (自) {
          const 目 = 自.链[自.位];
          const 回起点 = Math.hypot(目[0] - 起[0], 目[1] - 起[1]) < 1e-9;
          const 回末点 = 自.链 === 绘制态.链 && 自.位 === 绘制态.链.length - 1;
          const 同链端点 = 绘制态.起
            && 自.链 === 绘制态.起.链
            && 模型 && 模型.开线.includes(自.链)
            && 自.链.length >= 3
            && (绘制态.起.位 === 0 || 绘制态.起.位 === 自.链.length - 1)
            && (自.位 === 0 || 自.位 === 自.链.length - 1)
            && 自.位 !== 绘制态.起.位;
          // 起笔和落笔都落在同一个已有环上：这一笔和环上两点之间的弦自己闭成新环。
          // 不要走 找路径（它只搜开线），否则会落成一条面工具识别不到的开线。
          const 同环端点 = 绘制态.起
            && 自.链 === 绘制态.起.链
            && 模型 && 模型.环.includes(自.链)
            && 自.链.length >= 3
            && 自.位 !== 绘制态.起.位;
          // 起笔/落笔分别落在「环」和「开线」上，且开线另一端也接在同一个环上：
          // 这一笔、整条开线和环上较长的一段应当合成一个环，不能只存成 2 点开线。
          const 环线相接 = 绘制态.起 && 自.链 !== 绘制态.链 && 模型
            && ((模型.环.includes(绘制态.起.链) && 模型.开线.includes(自.链))
              || (模型.开线.includes(绘制态.起.链) && 模型.环.includes(自.链)));
          if ((回起点 || 回末点) && 绘制态.链.length >= 3) {
            提交绘制(true);            // 回起点或再点一次末点：真正闭合成环
          } else if (同链端点) {
            闭合并环(自.链, 绘制态.链.concat([[目[0], 目[1]]]));  // 把目标端点也接在最后一笔末尾
          } else if (同环端点) {
            绘制态.链.push([目[0], 目[1]]);
            // 新链替换环上两端点之间的短弧：只留一个环，桥由新链的多段组成。
            if (!沿短弧成环(自.链, 绘制态.起.位, 自.位, 绘制态.链)) 提交绘制(false);
          } else if (环线相接 && 合并环与开线(自, 目)) {
            // 合并环与开线 内部会拆掉源环/源开线并落下新环
          } else if (绘制态.起 && 自.链 !== 绘制态.链) {
            const 路 = 找路径(自, 绘制态.起);
            if (路 && 路.点.length >= 2 && 绘制态.链.length + 路.点.length - 1 >= 3) {
              绘制态.链.push([目[0], 目[1]]);
              提交环(绘制态.链.concat(路.点.slice(1, -1)), 路.链们);
            } else {
              绘制态.链.push([目[0], 目[1]]);
              记历史合并('绘制');
              提交绘制(false);
            }
          } else {
            if (自.链 !== 绘制态.链) 绘制态.链.push([目[0], 目[1]]);
            记历史合并('绘制');
            提交绘制(false);          // 连到别的点：作为开线结束
          }
        } else {
          const m = 屏幕到模型(px, py);
          if (m) { 绘制态.链.push(m); 记历史合并('绘制'); 画(); }
        }
      } else if (近 && 近.注记) {
        // 从孤立点起笔：不消费这个点，和从已有链顶点起笔的行为一致。
        绘制态 = { 链: [[近.点[0], 近.点[1]]], 起: null };
        记历史合并('绘制');
        画();
      } else if (近) {
        const 起 = [近.链[近.位][0], 近.链[近.位][1]];
        绘制态 = { 链: [起.slice()], 起: { 链: 近.链, 位: 近.位, 点: 起 } };
        记历史合并('绘制');
        画();
      } else {
        const m = 屏幕到模型(px, py);
        if (m) { 绘制态 = { 链: [m], 起: null }; 记历史合并('绘制'); 画(); }
      }
      e.preventDefault();
      return;
    }

    // 面模式：按下先不选，拖出 5px 进入套索；没拖动就在松开时按普通单击选面。
    if (工具 === '面' && !中键) {
      e.preventDefault();
      面拖拽 = {
        起点: [px, py],
        点们: [[px, py]],
        加选: !!(e.ctrlKey || e.metaKey),
        拖动: false,
        色: 取当前遮罩色(),
      };
      清套索覆盖();
      try { 画布.setPointerCapture(e.pointerId); } catch (错) { /* 合成事件 */ }
      return;
    }
    // 顶点模式：左键只拖已显示的顶点（倍率 ≥ 10 才画点），空处不做事；视角只能用中键
    if (工具 === '顶点' && !中键 && !空格按下 && 选中层 && 视图.倍率 >= 9.999) {
      const 近 = 找顶点(px, py);
      if (近) {
        拖拽 = { 型: '点', 链: 近.链, 位: 近.位 };
        try { 画布.setPointerCapture(e.pointerId); } catch (错) { /* 合成事件 */ }
        e.preventDefault();
        return;
      }
    }
    // 顶点模式左键点到空处：不选中、不平移、不碰手柄
    if (工具 === '顶点' && !中键) return;
    const 多选键 = e.ctrlKey || e.metaKey;
    // 手柄优先于图层命中：手柄是屏幕距离判断，本来就不需要重建屏幕形状。
    // Ctrl 点手柄仍保留原来的多选语义，所以 Ctrl 时不先抓手柄。
    if (!空格按下 && e.button === 0 && !多选键 && 工具 === '选择' && 手柄) {
      if (距点(px, py, 手柄.旋点) <= 10) {
        const 轴心模型 = 选中框模型中心();
        const 轴心屏 = 轴心模型 ? 平面到屏幕(轴心模型) : null;
        const 心 = 轴心屏 || 投影(投([参数.经度, 参数.纬度])) || [px, py];
        拖拽 = {
          型: '旋柄', 起角: Math.atan2(py - 心[1], px - 心[0]), 起旋转: 参数.旋转,
          轴心模型: 轴心屏 ? 轴心模型 : null, 轴心屏,
        };
        try { 画布.setPointerCapture(e.pointerId); } catch (错) { /* 合成事件 */ }
        e.preventDefault();
        return;
      }
      for (const 角 of 手柄.角点) {
        if (距点(px, py, 角) <= 8) {
          const 框心 = [(手柄.框[0] + 手柄.框[2]) / 2, (手柄.框[1] + 手柄.框[3]) / 2];
          拖拽 = { 型: '缩放', 起角径: 参数.角径, 起距: Math.max(1, 距点(px, py, 框心)) };
          try { 画布.setPointerCapture(e.pointerId); } catch (错) { /* 合成事件 */ }
          e.preventDefault();
          return;
        }
      }
    }
    let 地名命中 = (!空格按下 && !中键 && 工具 === '选择') ? 找地名(px, py) : null;
    let 几何层 = null;
    // 点击候选必须做一次真实命中；不能用层屏幕框预筛，否则未填充面/刚载入的层
    // 可能框还没准备好，导致“看到了却点不中”。
    if (!空格按下 && !中键) 几何层 = 在图形上(px, py);
    let 命中层 = null;
    if (地名命中) {
      const 地序 = 图层表.indexOf(地名命中.层);
      const 几序 = 几何层 ? 图层表.findIndex((l) => l.id === 几何层) : -1;
      // 同一层文字画在几何之上；低层文字不能抢高层面的点击。
      if (地序 >= 几序) 命中层 = 地名命中.层.id;
      else 地名命中 = null;
    }
    if (!命中层 && 几何层) 命中层 = 几何层;
    // 选择工具的一切左键按下都先挂起：原地松开 = 点击选择/清空；
    // 无 Ctrl 拖动已选对象 = 移动；无 Ctrl 拖到其它地方 = 视角；Ctrl 拖动 = 套索。
    if (工具 === '选择' && !空格按下 && !中键 && e.button === 0) {
      const 命中层对象 = 命中层 ? (图层表.find((l) => l.id === 命中层) || null) : null;
      const 已选 = !!(命中层 && 选中 && (多选.has(命中层) || (选中层 && 选中层.id === 命中层)));
      选择按下 = {
        起: [px, py],
        层: 命中层对象,
        地名: 地名命中,
        加选: 多选键,
        shift: e.shiftKey,
        已选,
      };
      悬停.有效 = true; 悬停.有 = !!命中层; 悬停.px = px; 悬停.py = py;
      悬停.签 = 当前命中签(); 悬停.时 = performance.now();
      更新光标();
      try { 画布.setPointerCapture(e.pointerId); } catch (错) { /* 合成事件 */ }
      e.preventDefault();
      return;
    }
    // 非对象命中：中键/空格或没有对象可选时，走原来的视角拖动。
    if (投影项.球) {
      拖拽 = { 型: '球', 起: [px, py], 起四元数: 球四元数.slice(), 起向量: 屏幕球向量(px, py) };
    } else {
      拖拽 = { 型: '平', 起: [px, py], 末: [px, py], 偏移: { x: 偏移.x, y: 偏移.y } };
    }
    try { 画布.setPointerCapture(e.pointerId); } catch (错) { /* 合成事件没有真实 pointerId */ }
    e.preventDefault();
  });

  // 改旋转时同步挪动摆位锚点，让「当前选框中心」在屏幕上保持不动。
  function 保持旋转轴心(d) {
    if (!d.轴心模型 || !d.轴心屏) return;
    for (let i = 0; i < 4; i++) {
      const 现 = 平面到屏幕(d.轴心模型);
      if (!现) return;
      const dx = d.轴心屏[0] - 现[0], dy = d.轴心屏[1] - 现[1];
      if (Math.hypot(dx, dy) < 0.05) return;
      const 世现 = 反投(现), 世靶 = 反投(d.轴心屏);
      if (!世现 || !世靶) return;
      const Δ经 = K.规范经度(世靶[0] - 世现[0]);
      const Δ纬 = 世靶[1] - 世现[1];
      if (!isFinite(Δ经) || !isFinite(Δ纬)) return;
      参数.经度 = K.规范经度(参数.经度 + Δ经);
      参数.纬度 = Math.max(-90, Math.min(90, 参数.纬度 + Δ纬));
    }
  }

  画布.addEventListener('pointermove', (e) => {
    // 先把指针经纬度写进底栏，绘制/擦除/拖拽分支提前 return 时也能实时更新
    刷指针(e);
    if (!地形模式 && !模型 && !(window.底图 && window.底图.有图())
      && !选择按下 && !面拖拽 && !线套索 && !图层表.length) {
      上次指针 = null; 重置悬停(); 更新光标();
      return;
    }
    const [px, py] = 取坐标(e);
    上次指针 = [px, py]; 上次Shift = e.shiftKey;
    更新光标();
    if (地形模式) {
      if (地形高度拖拽) {
        if (!(e.buttons & 2)) {
          地形结束高度拖拽(px, py);
          return;
        }
        地形高度拖到(px, py);
        return;
      }
      if (地形点拖拽) {
        if (!(e.buttons & 1)) {
          地形结束点拖拽(px, py);
          return;
        }
        地形点拖到(px, py);
        return;
      }
      if (地形擦除) {
        if (!(e.buttons & 1)) {
          地形擦除结束();
          更新地形悬停(px, py);
          return;
        }
        // 指针跳得快时按合并事件补擦中间位置，避免掠过的顶点漏擦。
        const 原始事件们 = typeof e.getCoalescedEvents === 'function' ? e.getCoalescedEvents() : [];
        const 事件们 = 原始事件们.length ? 原始事件们 : [e];
        for (const ev of 事件们) {
          let cx = px, cy = py;
          try { [cx, cy] = 取坐标(ev); } catch (错) { /* 合成事件 */ }
          地形擦除拖动(cx, cy);
        }
        if (px !== 地形指针屏?.[0] || py !== 地形指针屏?.[1]) 地形擦除拖动(px, py);
        return;
      }
      // 与正常模式一致：按住空格后直接移动鼠标就进入视角拖动，不必再点左键。
      if (!拖拽 && 空格按下) {
        if (投影项.球) {
          拖拽 = { 型: '球', 起: [px, py], 起四元数: 球四元数.slice(), 起向量: 屏幕球向量(px, py) };
        } else {
          拖拽 = { 型: '平', 起: [px, py], 末: [px, py], 偏移: { x: 偏移.x, y: 偏移.y } };
        }
      }
      if (!拖拽) {
        更新地形悬停(px, py);
        return;
      }
      // 中键/空格的视角拖动继续走下面的通用拖拽逻辑。
    }
    if (选择按下) {
      const 按 = 选择按下;
      if (e.ctrlKey || e.metaKey) 按.加选 = true;
      if (Math.hypot(px - 按.起[0], py - 按.起[1]) < 5) return;
      选择按下 = null;
      if (按.已选 && 按.地名) {
        if (!选中层 || 选中层.id !== 按.层.id) 设当前层(按.层.id, true, false);
        const 锚 = 按.地名.屏;
        拖拽 = {
          型: '地名', 层: 按.层, 地: 按.地名.地, 位: 按.地名.位, 起: 按.起,
          // 文字可能被避让挪开；拖文字时保持指针相对锚点的偏移，避免一点就跳回文字位置。
          锚偏: 锚 ? [按.起[0] - 锚[0], 按.起[1] - 锚[1]] : [0, 0],
        };
      } else if (按.已选 && 按.层) {
        if (!选中层 || 选中层.id !== 按.层.id) 设当前层(按.层.id, true, false);
        if (按.shift) {
          const 轴心模型 = 选中框模型中心();
          const 轴心屏 = 轴心模型 ? 平面到屏幕(轴心模型) : null;
          const 心 = 轴心屏 || 投影(投([参数.经度, 参数.纬度])) || 按.起;
          拖拽 = {
            型: '旋', 起角: Math.atan2(按.起[1] - 心[1], 按.起[0] - 心[0]), 起旋转: 参数.旋转,
            轴心模型: 轴心屏 ? 轴心模型 : null, 轴心屏,
          };
        } else {
          const 层们 = 图层表.filter((l) => 多选.has(l.id));
          if (层们.length > 1) {
            拖拽 = {
              型: '多摆', 起世界: 反投(按.起),
              层们: 层们.map((l) => ({ 层: l, 起经: l.摆位.经度, 起纬: l.摆位.纬度 })),
            };
          } else {
            拖拽 = { 型: '摆', 起参数: { 经度: 参数.经度, 纬度: 参数.纬度 }, 起世界: 反投(按.起) };
          }
        }
      } else if (投影项.球) {
        拖拽 = { 型: '球', 起: 按.起, 起四元数: 球四元数.slice(), 起向量: 屏幕球向量(按.起[0], 按.起[1]) };
      } else {
        拖拽 = { 型: '平', 起: 按.起, 末: 按.起, 偏移: { x: 偏移.x, y: 偏移.y } };
      }
      return;
    }
    if (面拖拽) {
      if (e.ctrlKey || e.metaKey) 面拖拽.加选 = true;
      const 原始事件们 = typeof e.getCoalescedEvents === 'function' ? e.getCoalescedEvents() : [];
      const 事件们 = 原始事件们.length ? 原始事件们 : [e];
      const 点们 = 面拖拽.点们;
      for (const ev of 事件们) {
        let cx = px, cy = py;
        try { [cx, cy] = 取坐标(ev); } catch (错) { /* 合成事件 */ }
        if (!面拖拽.拖动 && Math.hypot(cx - 面拖拽.起点[0], cy - 面拖拽.起点[1]) >= 5) {
          面拖拽.拖动 = true;
        }
        if (!面拖拽.拖动) continue;
        const 末 = 点们[点们.length - 1];
        if ((!末 || Math.hypot(cx - 末[0], cy - 末[1]) >= 2) && 点们.length < 4096) {
          点们.push([cx, cy]);
        }
      }
      if (面拖拽.拖动) 排画套索();
      return;
    }
    if (线套索) {
      if (e.ctrlKey || e.metaKey) 线套索.加选 = true;
      const 原始事件们 = typeof e.getCoalescedEvents === 'function' ? e.getCoalescedEvents() : [];
      const 事件们 = 原始事件们.length ? 原始事件们 : [e];
      const 点们 = 线套索.点们;
      for (const ev of 事件们) {
        let cx = px, cy = py;
        try { [cx, cy] = 取坐标(ev); } catch (错) { /* 合成事件 */ }
        if (!线套索.拖动 && Math.hypot(cx - 线套索.起点[0], cy - 线套索.起点[1]) >= 5) {
          线套索.拖动 = true;
        }
        if (!线套索.拖动) continue;
        const 末 = 点们[点们.length - 1];
        if ((!末 || Math.hypot(cx - 末[0], cy - 末[1]) >= 2) && 点们.length < 4096) {
          点们.push([cx, cy]);
        }
      }
      if (线套索.拖动) 排画套索();
      return;
    }
    if (工具 === '选择' && !拖拽) 排悬停(px, py, e.shiftKey);
    if (!拖拽 && 空格按下 && 投影项) {
      if (投影项.球) {
        拖拽 = { 型: '球', 起: [px, py], 起四元数: 球四元数.slice(), 起向量: 屏幕球向量(px, py) };
      } else {
        拖拽 = { 型: '平', 起: [px, py], 末: [px, py], 偏移: { x: 偏移.x, y: 偏移.y } };
      }
      更新光标();
    }
    if (工具 === '擦除') {
      擦除指针 = [px, py];
      if (!拖拽) {
        // 多个 pointermove 合并到下一帧擦一次；但必须把中间经过的位置也记下来，
        // 否则上一帧卡住 40ms 时，鼠标已经移到下一处，中间那一段就漏擦了。
        if (e.buttons & 1) {
          const 原始事件们 = typeof e.getCoalescedEvents === 'function' ? e.getCoalescedEvents() : [];
          const 事件们 = 原始事件们.length ? 原始事件们 : [e];
          for (const ev of 事件们) {
            let cx = px, cy = py;
            try { [cx, cy] = 取坐标(ev); } catch (错) { /* 合成事件 */ }
            擦加路径点(cx, cy);
          }
          排擦();
        } else 画();
        return;
      }
      // 有平移/转球拖拽：只更新圆圈位置，继续走下面的视角逻辑
    }
    if (工具 === '绘制' && !拖拽) {
      绘指针 = [px, py];
      const 近 = 找绘制点(px, py, true);
      const 旧 = 绘制悬停;
      绘制悬停 = 近;
      if (绘制态 && (e.buttons & 1)) {
        const 末 = 绘制态.链[绘制态.链.length - 1];
        const 屏末 = 末 ? 平面到屏幕(末) : null;
        const 距 = 屏末 ? Math.hypot(屏末[0] - px, 屏末[1] - py) : 999;
        const m = 屏幕到模型(px, py);
        if (m && 距 >= 6) { 绘制态.链.push(m); 记历史合并('绘制'); }
        画();
        return;
      }
      const 变了 = (!旧 !== !近) || (旧 && 近 && (旧.链 !== 近.链 || 旧.位 !== 近.位));
      if (绘制态 || 变了) 画();
      return;
    }

    if (拖拽 && 拖拽.型 === '地名') {
      if (!拖拽.动 && 拖拽.起 && Math.hypot(px - 拖拽.起[0], py - 拖拽.起[1]) < 3) return;
      const 偏 = 拖拽.锚偏 || [0, 0];
      const m = 屏幕到模型(px - 偏[0], py - 偏[1]);
      if (m && 拖拽.地) {
        拖拽.地.点 = [m[0], m[1]];
        拖拽.动 = true;
        标几何脏(模型);
        画();
      }
      return;
    }
    if (拖拽 && 拖拽.型 === '点') {
      const 吸 = e.altKey ? null : 找吸附(px, py, 拖拽);
      const m = 屏幕到模型(px, py);
      if (吸) {
        拖拽.链[拖拽.位] = [吸.点[0], 吸.点[1]];
        拖拽.吸附 = 吸;
        拖拽.动 = true;
        标几何脏(模型);
        画();
        return;
      }
      拖拽.吸附 = null;
      if (m) { 拖拽.链[拖拽.位] = m; 拖拽.动 = true; 标几何脏(模型); 画(); }
      return;
    }
    if (拖拽 && 拖拽.型 === '球') {
      if (!拖拽.动 && 拖拽.起 && Math.hypot(px - 拖拽.起[0], py - 拖拽.起[1]) > 6) 拖拽.动 = true;
      const v1 = 屏幕球向量(px, py);
      球四元数 = 四元数乘(从向量到向量(拖拽.起向量, v1), 拖拽.起四元数);
      同步球视图();
      建投影(); 画(); 刷诊断(); return;
    }
    if (拖拽 && 拖拽.型 === '多摆') {
      拖拽.动 = true;
      const 世界 = 反投([px, py]);
      if (世界 && 拖拽.起世界) {
        const Δ经 = K.规范经度(世界[0] - 拖拽.起世界[0]);
        const Δ纬 = 世界[1] - 拖拽.起世界[1];
        for (const 项 of 拖拽.层们) {
          项.层.摆位.经度 = K.规范经度(项.起经 + Δ经);
          项.层.摆位.纬度 = Math.max(-90, Math.min(90, 项.起纬 + Δ纬));
        }
        同步顶栏();
        画(); 刷诊断();
      }
      return;
    }
    if (拖拽 && 拖拽.型 === '摆') {
      拖拽.动 = true;
      const 世界 = 反投([px, py]);
      if (世界 && 拖拽.起世界) {
        const Δ经 = K.规范经度(世界[0] - 拖拽.起世界[0]);
        const Δ纬 = 世界[1] - 拖拽.起世界[1];
        参数.经度 = K.规范经度(拖拽.起参数.经度 + Δ经);
        参数.纬度 = Math.max(-90, Math.min(90, 拖拽.起参数.纬度 + Δ纬));
        写经度框(参数.经度);
        纬度框.value = Number(参数.纬度.toFixed(6));
        画(); 刷诊断();
      }
      return;
    }
    if (拖拽 && (拖拽.型 === '旋' || 拖拽.型 === '旋柄')) {
      拖拽.动 = true;
      const 心 = 拖拽.轴心屏 || 投影(投([参数.经度, 参数.纬度]));
      if (心) {
        const 角 = Math.atan2(py - 心[1], px - 心[0]);
        参数.旋转 = K.规范经度(拖拽.起旋转 + (角 - 拖拽.起角) * R2D);
        保持旋转轴心(拖拽);
        旋转框.value = Number(参数.旋转).toFixed(2);
        弯曲框.value = Number(参数.弯曲).toFixed(2);
        写经度框(参数.经度);
        纬度框.value = Number(参数.纬度).toFixed(6);
        画(); 刷诊断();
      }
      return;
    }
    if (拖拽 && 拖拽.型 === '缩放') {
      拖拽.动 = true;
      const [框左, 框上, 框右, 框下] = 手柄 ? 手柄.框 : [0, 0, 0, 0];
      const 框心 = [(框左 + 框右) / 2, (框上 + 框下) / 2];
      const 比 = Math.max(1, 距点(px, py, 框心)) / 拖拽.起距;
      参数.角径 = Math.max(0.02, Math.min(360, 拖拽.起角径 * 比));
      角径框.value = Number(参数.角径.toFixed(2));
      画(); 刷诊断();
      return;
    }
    if (拖拽 && 拖拽.型 === '旋') {
      const 心 = 投影(投([参数.经度, 参数.纬度]));
      if (心) {
        const 角 = Math.atan2(py - 心[1], px - 心[0]);
        参数.旋转 = K.规范经度(拖拽.起旋转 + (角 - 拖拽.起角) * R2D);
        旋转框.value = Number(参数.旋转).toFixed(2);
        弯曲框.value = Number(参数.弯曲.toFixed(2));
        画(); 刷诊断();
      }
      return;
    }
    if (拖拽 && 拖拽.型 === '平') {
      const dx = px - 拖拽.末[0], dy = py - 拖拽.末[1];
      if (!拖拽.动 && 拖拽.起 && Math.hypot(px - 拖拽.起[0], py - 拖拽.起[1]) > 6) 拖拽.动 = true;
      拖拽.末 = [px, py];
      拉平(dx, dy);
      刷指针(e);
      return;
    }
    // 悬停提示：手柄 > 图形 > 空白；真正的 cursor 已由顶部/尾随 hover 更新。
    刷指针(e);
  });

  function 拉平(dx, dy) {
    // 把像素位移折算成视图中心的变化：取画布中心与偏移一个像素后的经纬度差
    const [宽, 高] = 尺寸();
    const 中心 = 投影.invert([宽 / 2, 高 / 2]);
    const 旁 = 投影.invert([宽 / 2 + 8, 高 / 2 + 8]);
    if (!中心 || !旁) return;
    const 斜 = 投影.invert([宽 / 2 - 8, 高 / 2 + 8]);
    if (!斜) return;
    const 每x = (中心[0] - 旁[0]) / 8, 每y = (中心[1] - 斜[1]) / 8;
    视图.经度 = K.规范经度(视图.经度 + dx * 每x);
    视图.纬度 = Math.max(-90, Math.min(90, 视图.纬度 + dy * 每y));
    建投影(); 画(); 刷诊断();
  }

  画布.addEventListener('pointerup', (e) => {
    if (地形模式 && (地形高度拖拽 || 地形点拖拽 || 地形擦除)) {
      let cx = null, cy = null;
      try { [cx, cy] = 取坐标(e); } catch (错) { /* 合成 pointerup 可能没有坐标 */ }
      if (地形高度拖拽) 地形结束高度拖拽(cx, cy);
      else if (地形点拖拽) 地形结束点拖拽(cx, cy);
      else 地形擦除结束();
      return;
    }
    if (选择按下) {
      const 按 = 选择按下;
      选择按下 = null;
      if (按.层) {
        if (按.加选) 切多选(按.层.id);
        else {
          多选 = new Set([按.层.id]);
          多选锚 = 按.层.id;
          设当前层(按.层.id, false, false);
        }
        画(); 刷诊断();
      } else if (!按.加选) {
        清空选中();
        刷诊断();
      }
      return;
    }
    if (面拖拽) {
      const 拖 = 面拖拽;
      面拖拽 = null;
      清套索覆盖();
      let 末屏 = 拖.起点;
      try {
        const [px, py] = 取坐标(e);
        末屏 = [px, py];
        const 末 = 拖.点们[拖.点们.length - 1];
        if (!末 || Math.hypot(px - 末[0], py - 末[1]) > 1) 拖.点们.push([px, py]);
      } catch (错) { /* 合成 pointerup 可能没有坐标 */ }
      const 加选 = 拖.加选 || !!(e.ctrlKey || e.metaKey);
      const 拖动 = 拖.拖动 || Math.hypot(末屏[0] - 拖.起点[0], 末屏[1] - 拖.起点[1]) >= 5;
      if (拖动) 提交面套索(拖.点们, 加选);
      else 面单击选择(拖.起点[0], 拖.起点[1], 加选);
      画(); 刷诊断();
      return;
    }
    if (线套索) {
      const 拖 = 线套索;
      线套索 = null;
      清套索覆盖();
      let 末屏 = 拖.起点;
      try {
        const [px, py] = 取坐标(e);
        末屏 = [px, py];
        const 末 = 拖.点们[拖.点们.length - 1];
        if (!末 || Math.hypot(px - 末[0], py - 末[1]) > 1) 拖.点们.push([px, py]);
      } catch (错) { /* 合成 pointerup 可能没有坐标 */ }
      const 加选 = 拖.加选 || !!(e.ctrlKey || e.metaKey);
      const 拖动 = 拖.拖动 || Math.hypot(末屏[0] - 拖.起点[0], 末屏[1] - 拖.起点[1]) >= 5;
      if (拖动) 提交线套索(拖.点们, 加选);
      // 没有拖动仍按旧线工具语义：空白单击清空线选中（Ctrl 单击也不保留）。
      else { 线遮罩们 = []; 画(); }
      刷诊断();
      return;
    }
    清排擦(true);
    擦按下 = false;
    // 拖动中故意跳过的“收紧模型尺寸”在松手后补一次；只改一次元数据/角径，
    // 不再让每次擦除都使屏幕坐标缓存和整层线缓存失效。
    if (擦需收紧) {
      擦需收紧 = false;
      if (模型 && 收紧模型尺寸()) {
        标几何脏(模型);
        请求重定心(选中层);
        保存();
        画();
        刷空态();
      }
    }
    if (工具 === '擦除') {
      保存();
      刷诊断();
    }
    擦屏缓存 = new WeakMap();
    擦路径 = [];
    // 空白处「点一下没拖动」= 取消选中
    if (拖拽 && !拖拽.动 && (拖拽.型 === '平' || 拖拽.型 === '球') && 选中) {
      设选中态(false);
    }
    if (拖拽 && 拖拽.动 && (拖拽.型 === '摆' || 拖拽.型 === '多摆' || 拖拽.型 === '旋' || 拖拽.型 === '旋柄' || 拖拽.型 === '缩放' || 拖拽.型 === '点' || 拖拽.型 === '地名')) {
      // 缩放/顶点拖动会改变实际框大小；先重定心，再让这次撤销记在正确原点上。
      if (拖拽.型 === '缩放' || 拖拽.型 === '点') {
        请求重定心(选中层, 拖拽.型 === '缩放');
      }
      记历史();
    }
    拖拽 = null;
    更新光标();
    if (地形模式) {
      try {
        const [px, py] = 取坐标(e);
        更新地形悬停(px, py);
      } catch (错) { /* 合成 pointerup 可能没有坐标 */ }
      排画地形();
    }
    if (工具 === '选择' && 上次指针) 排悬停(上次指针[0], 上次指针[1], 上次Shift);
  });
  画布.addEventListener('pointercancel', () => {
    清排擦(); 擦按下 = false; 擦需收紧 = false; 擦屏缓存 = new WeakMap(); 擦路径 = []; 拖拽 = null;
    if (地形点拖拽) 地形结束点拖拽();
    if (地形高度拖拽) 地形结束高度拖拽();
    if (地形擦除) 地形擦除结束();
    if (地形模式) 更新光标();
    let 有套索 = false;
    if (面拖拽) { 面拖拽 = null; 清套索覆盖(); 有套索 = true; }
    if (线套索) { 线套索 = null; 清套索覆盖(); 有套索 = true; }
    选择按下 = null;
    if (有套索 || 重置悬停()) 画();
    更新光标();
  });
  画布.addEventListener('pointerleave', () => {
    绘指针 = null; 绘制悬停 = null;
    上次指针 = null;
    if (地形模式) {
      地形悬停格 = null;
      地形指针 = null;
      if (!地形擦除 && !地形点拖拽 && !地形高度拖拽) {
        地形指针屏 = null;
        地形悬停点 = null;
        地形隐藏高度弹窗();
      }
      if (地形画待) { cancelAnimationFrame(地形画待); 地形画待 = 0; }
      画地形();
    }
    if (重置悬停()) 画();
    if (工具 === '擦除') { 清排擦(); 擦按下 = false; 擦除指针 = null; 擦路径 = []; 画(); }
  if (工具 === '绘制') 画();
    if (!拖拽) { 指针 = null; 刷诊断(); }
    更新光标();
  });

  画布.addEventListener('wheel', (e) => {
    if (!地形模式 && !模型 && !(window.底图 && window.底图.有图())) return;
    e.preventDefault();
    滚轮活跃到 = Date.now() + 150;
    const [px, py] = 取坐标(e);
    上次指针 = [px, py]; 上次Shift = e.shiftKey;
    更新光标();
    if (工具 === '选择') 排悬停(px, py, e.shiftKey);
    const 锚 = 投影.invert([px, py]);
    const 倍 = Math.pow(1.0016, -e.deltaY);
    视图.倍率 = Math.min(4000, Math.max(0.05, 视图.倍率 * 倍));
    建投影();
    if (!投影项.球 && 锚 && isFinite(锚[0])) {
      // 以指针为锚点：把锚点重新搬回指针位置
      const 新 = 投影.invert([px, py]);
      if (新 && isFinite(新[0])) {
        视图.经度 = K.规范经度(视图.经度 + (锚[0] - 新[0]));
        视图.纬度 = Math.max(-90, Math.min(90, 视图.纬度 + (锚[1] - 新[1])));
        建投影();
      }
    }
    同步倍率框();
    画(); 刷诊断();
  }, { passive: false });

  // 空格 = 平移修饰键（捕获阶段，且不让下拉框抢走空格）
  window.addEventListener('keydown', (e) => {
    if (弹窗开着() || 帮助开着() || 设置开着() || 快捷键录制) return;
    if (e.key === 'Shift') {
      上次Shift = true;
      if (工具 === '选择' && 上次指针) 排悬停(上次指针[0], 上次指针[1], true);
      更新光标();
    }
    if (工具 === '擦除' && !地形模式) {
      const 放大 = 匹配快捷键('橡皮放大', e);
      const 缩小 = 匹配快捷键('橡皮缩小', e);
      if (放大 || 缩小) {
        const 焦0 = document.activeElement;
        if (!焦0 || !/^(INPUT|TEXTAREA)$/.test(焦0.tagName)) {
          擦除半径 = Math.max(6, Math.min(220, 擦除半径 * (放大 ? 1.05 : 1 / 1.05)));
          e.preventDefault(); 画(); return;
        }
      }
    }
    // 未选中对象 / 按住空格：w/s 缩放视图，a/d 在地球仪上旋转视角
    if (空格按下 || !选中) {
      const 键 = e.key;
      const 视图键 = (键 === 'w' || 键 === 'W' || 键 === 's' || 键 === 'S' || 键 === 'a' || 键 === 'A' || 键 === 'd' || 键 === 'D');
      const 焦 = document.activeElement;
      const 在输入 = 焦 && /^(INPUT|TEXTAREA)$/.test(焦.tagName);
      if (视图键 && !在输入) {
        const 大 = e.shiftKey;
        const 倍 = 大 ? 1.5 : 1.05;
        let 动过 = true;
        if (键 === 'w' || 键 === 'W') 视图.倍率 = Math.min(4000, 视图.倍率 * 倍);
        else if (键 === 's' || 键 === 'S') 视图.倍率 = Math.max(0.05, 视图.倍率 / 倍);
        else if (投影项 && 投影项.球) {
          const Δ = 大 ? 15 : 1;
          if (键 === 'a' || 键 === 'A') 视图.转角 = (视图.转角 || 0) + Δ;   // 看起来逆时针
          else 视图.转角 = (视图.转角 || 0) - Δ;
        } else 动过 = false;
        if (动过) {
          e.preventDefault();
          同步倍率框(); 建投影(); 画(); 刷诊断();
          return;
        }
      }
    }

    // 选中对象后的键盘微调（输入框里打字时不抢；地形模式只保留视角键）
    if (选中 && !地形模式) {
      const 焦 = document.activeElement;
      // 只有真正的文本/数字输入框才让键；<select> 拿到焦点时我们照常处理（否则方向键被下拉框吃掉）
      const 在输入 = 焦 && /^(INPUT|TEXTAREA)$/.test(焦.tagName);
      if (!在输入) {
        // 方向键：0.5° / 倍率，Shift 十倍
        const 移步 = (0.5 / Math.max(1e-9, 视图.倍率)) * (e.shiftKey ? 10 : 1);
        // W/S：跨度控件的一个步长（读 input 的 step），Shift 十个步长
        const 径步 = (Number(角径框.step) || 0.1) * (e.shiftKey ? 10 : 1);
        // A/D：0.3° / 倍率（不吸附）；Shift 时按 5° 吸附
        const 转步 = 0.3 / Math.max(1e-9, 视图.倍率);
        let 动过 = true;
        switch (e.key) {
          case 'ArrowLeft': 参数.经度 = K.规范经度(参数.经度 - 移步); break;
          case 'ArrowRight': 参数.经度 = K.规范经度(参数.经度 + 移步); break;
          case 'ArrowUp': 参数.纬度 = Math.min(90, 参数.纬度 + 移步); break;
          case 'ArrowDown': 参数.纬度 = Math.max(-90, 参数.纬度 - 移步); break;
          case 'w': case 'W': 参数.角径 = Math.min(360, 参数.角径 + 径步); break;
          case 's': case 'S': 参数.角径 = Math.max(0.01, 参数.角径 - 径步); break;
          case 'j': case 'J': {
            // 小写：细调 1°/倍率；大写（Shift）：吸附到 15° 的整数倍
            const 弯曲细 = e.shiftKey
              ? 吸附角(参数.弯曲 - 15, 15)
              : 参数.弯曲 - 1 / Math.max(1e-6, 视图.倍率);
            参数.弯曲 = Math.max(-360, Math.min(360, 弯曲细));
            break;
          }
          case 'k': case 'K': {
            const 弯曲粗 = e.shiftKey
              ? 吸附角(参数.弯曲 + 15, 15)
              : 参数.弯曲 + 1 / Math.max(1e-6, 视图.倍率);
            参数.弯曲 = Math.max(-360, Math.min(360, 弯曲粗));
            break;
          }
          case 'a': case 'A':
            参数.旋转 = e.shiftKey ? 吸附角(参数.旋转 - 5, 5) : 参数.旋转 - 转步;
            break;
          case 'd': case 'D':
            参数.旋转 = e.shiftKey ? 吸附角(参数.旋转 + 5, 5) : 参数.旋转 + 转步;
            break;
          default: 动过 = false;
        }
        if (动过) {
          e.preventDefault();
          记历史合并('键盘');
          写经度框(参数.经度);
          纬度框.value = Number(参数.纬度.toFixed(6));
          角径框.value = Number(参数.角径.toFixed(2));
          旋转框.value = Number(参数.旋转).toFixed(2);
          弯曲框.value = Number(参数.弯曲.toFixed(2));
          画(); 刷诊断();
          return;
        }
      }
    }
    if (e.code !== 'Space' && e.key !== ' ') return;
    const 焦点 = document.activeElement;
    if (焦点 && /^(INPUT|SELECT|TEXTAREA)$/.test(焦点.tagName)) 焦点.blur();
    e.preventDefault();
    空格按下 = true;
  }, { capture: true });

  window.addEventListener('keyup', (e) => {
    if (帮助开着() || 设置开着() || 快捷键录制) return;
    if (e.key === 'Shift') {
      上次Shift = false;
      if (工具 === '选择' && 上次指针) 排悬停(上次指针[0], 上次指针[1], false);
      return;
    }
    if (e.code !== 'Space' && e.key !== ' ') return;
    空格按下 = false;
    if (拖拽 && 拖拽.型) 拖拽 = null;
    更新光标();
    if (工具 === '选择' && 上次指针) 排悬停(上次指针[0], 上次指针[1], 上次Shift);
  });

  /* ══ 参数与载入 ════════════════════════════════════════ */

  function 设参数值(名, 值) {
    let v = Number(值);
    if (!isFinite(v)) return;
    if (名 === '纬度') v = Math.max(-90, Math.min(90, v));
    if (名 === '经度') v = K.规范经度(v);
    if (名 === '弯曲') v = Math.max(-360, Math.min(360, v));
    if (名 === '角径') v = Math.max(0.01, Math.min(360, v));
    参数[名] = v;
  }

  // 顶栏「经度」显示的是用户经度；内部摆位仍按画面坐标保存。
  function 写经度框(内部经度) {
    if (经度框) 经度框.value = Number(显示经度值(内部经度).toFixed(6));
  }

  经度框.addEventListener('change', () => {
    设参数值('经度', 内部经度值(经度框.value));
    写经度框(参数.经度);
    画(); 刷诊断(); 记历史();
  });
  纬度框.addEventListener('change', () => { 设参数值('纬度', 纬度框.value); 纬度框.value = 参数.纬度; 画(); 刷诊断();  记历史(); });
  // 角径/旋转用 input 事件：点上下箭头、按住也要实时跟着变，不能等松手
  角径框.addEventListener('input', () => { 设参数值('角径', 角径框.value); 画(); 请求重定心(选中层); 刷诊断(); });
  角径框.addEventListener('change', () => { 设参数值('角径', 角径框.value); 角径框.value = Number(参数.角径.toFixed(2)); 画(); 请求重定心(选中层); 刷诊断(); 记历史(); });
  旋转框.addEventListener('input', () => { 设参数值('旋转', 旋转框.value); 画(); 刷诊断(); });
  旋转框.addEventListener('change', () => { 设参数值('旋转', 旋转框.value); 旋转框.value = Number(参数.旋转).toFixed(2); 画(); 刷诊断(); 记历史(); });
  弯曲框.addEventListener('input', () => { 设参数值('弯曲', 弯曲框.value); 画(); 刷诊断(); });
  弯曲框.addEventListener('change', () => { 设参数值('弯曲', 弯曲框.value); 弯曲框.value = Number(参数.弯曲.toFixed(2)); 画(); 刷诊断();  记历史(); });
  function 有画布内容() {
    return !!(图层表.length || 图层组们.length
      || (window.底图 && window.底图.项列表 && window.底图.项列表().length));
  }

  function 开浮窗(开) {
    浮窗.hidden = !开;
    加号.setAttribute('aria-expanded', 开 ? 'true' : 'false');
    if (开 && 清除画布钮) 清除画布钮.disabled = !有画布内容();
    if (开 && 导出选中PNG钮) {
      const 选中 = 当前导出选中层们();
      导出选中PNG钮.disabled = !选中.length;
      导出选中PNG钮.textContent = 选中.length > 1
        ? '导出选中的 ' + 选中.length + ' 层 PNG…'
        : '导出选中图层 PNG…';
    }
  }

  加号.addEventListener('click', (e) => {
    e.stopPropagation();
    开浮窗(浮窗.hidden);
  });

  浮窗关.addEventListener('click', () => 开浮窗(false));
  浮窗.addEventListener('click', (e) => e.stopPropagation());
  document.addEventListener('click', () => { if (!浮窗.hidden) 开浮窗(false); });
  document.addEventListener('keydown', (e) => {
    if (帮助开着() || 设置开着() || 快捷键录制) return;
    if (e.key === 'Escape' && !浮窗.hidden) 开浮窗(false);
  });

  // 浮窗里的「内置样例」按钮：选完就收起浮窗
  // 二级菜单：给 450ms 宽限，鼠标斜着走过兄弟行时也不会掉出去
  for (const 有子 of document.querySelectorAll('.有子')) {
    const 子 = 有子.querySelector('.子菜单');
    if (!子) continue;
    let 计时 = 0;
    有子.addEventListener('mouseenter', () => {
      window.clearTimeout(计时);
      子.classList.add('开');
    });
    有子.addEventListener('mouseleave', () => {
      window.clearTimeout(计时);
      计时 = window.setTimeout(() => 子.classList.remove('开'), 450);
    });
  }

  for (const 钮 of document.querySelectorAll('[data-样例]')) {
    钮.addEventListener('click', () => {
       const 路径 = 钮.getAttribute('data-样例');
       if (路径) window.__内核.载入(路径).then(() => { 开浮窗(false); }).catch((err) => 错误提示('载入失败：' + err.message));
    });
  }

  for (const 钮 of document.querySelectorAll('[data-底图]')) {
    钮.addEventListener('click', () => {
      const 路径 = 钮.getAttribute('data-底图');
      if (路径) 载入底图源(路径).then(刷空态);
      开浮窗(false);
    });
  }

  底图文件.addEventListener('change', async () => {
    const 文件们 = [...(底图文件.files || [])];
    if (!文件们.length) return;
    // 先清空 value，允许用户再次选同一批文件；文件对象本身仍保留在 文件们 里
    底图文件.value = '';
    let 末 = null;
    for (const f of 文件们) { const id = await 载入底图源(f); if (id) 末 = id; }
    // 多选导入后只选最后一张，避免前面每张都把选区来回重置
    if (末) {
      const it = (window.底图.项列表 ? window.底图.项列表() : []).find((x) => x.id === 末);
      if (it) {
        选中底图 = true; 选中底图项 = 末; 多选 = new Set([末]); 多选锚 = 末;
        底图层.id = 末; 底图层.可见 = it.可见; 底图层.透明 = it.透明度; 底图层.明度 = it.明度;
        应用底图属性();
      }
    }
    刷空态(); 刷图层列表(); 画();
  });
  if (底图透明) 底图透明.addEventListener('input', () => {
    if (window.底图) window.底图.设透明度(Number(底图透明.value));
    画();
  });
  if (底图明度) 底图明度.addEventListener('input', () => {
    if (window.底图) window.底图.设明度(Number(底图明度.value));
    画();
  });
  底图清除.addEventListener('click', () => {
    if (window.底图) window.底图.清空();
    库写('底图', null);
    刷图层列表();
    画();
  });
  倍率框.addEventListener('change', () => {
    视图.倍率 = Math.min(4000, Math.max(0.05, Number(倍率框.value) || 1));
    同步倍率框(); 建投影(); 画(); 刷诊断();
  });

  for (const 项 of 投影表) {
    const o = document.createElement('option');
    o.value = 项.名; o.textContent = 项.名;
    投影选择.appendChild(o);
  }

  function 待办快照() {
    return {
      画待: !!画待,
      套索待画: !!套索待画,
      擦待: !!擦待,
      遮罩待补: !!遮罩待补,
      诊断待: !!诊断待,
      重定心计时: !!重定心计时,
      重定心待: [...重定心待],
      库定时: !!(typeof 库 !== 'undefined' && 库.定时),
      多选: [...多选],
      面遮罩: typeof 面遮罩们 !== 'undefined' ? 面遮罩们.length : 0,
      线遮罩: typeof 线遮罩们 !== 'undefined' ? 线遮罩们.length : 0,
      历史: typeof 历史 !== 'undefined' ? { 长: 历史.栈.length, 位: 历史.位, 字节: 历史.字节 } : null,
    };
  }

  function 记切换(旧名, 新名, 旧倍率, 新倍率) {
    切换代++;
    const 项 = {
      时: new Date().toISOString(),
      从: 旧名,
      到: 新名,
      旧倍率,
      新倍率,
      画布: [画布.width, 画布.height, dpr],
      可见层: 图层表.reduce((n, 层) => n + (层.可见 ? 1 : 0), 0),
      待办: 待办快照(),
    };
    切换日志.push(项);
    if (切换日志.length > 20) 切换日志.shift();
    if (探针) 探针.标('切换:前', 项);
    return 项;
  }

  // 投影切换时丢弃平面专用缓存；球面的线/面/分块缓存保留，切回可立即复用。
  function 清平面缓存() {
    if (画待) { cancelAnimationFrame(画待); 画待 = 0; }
    平面屏缓存 = new WeakMap();
    平面原缓存 = new WeakMap();
    平面原投影 = null;
    平面原投影名 = '';
    平面底图签 = '';
    if (遮罩待补) { clearTimeout(遮罩待补); 遮罩待补 = 0; }
    清命中缓存();
  }

  投影选择.addEventListener('change', () => {
    投影选择.blur();
    const 项 = 投影表.find((x) => x.名 === 投影选择.value) || 投影表[0];
    const 旧名 = 投影项.名, 旧倍率 = 视图.倍率;
    投影项 = 项;
    if (项.球) {
      设球中心(视图.经度, 视图.纬度);
      视图.倍率 = 1;
    } else {
      视图.倍率 = 1;
      偏移 = { x: 0, y: 0 };
    }
    const 切换项 = 记切换(旧名, 项.名, 旧倍率, 视图.倍率);
    清平面缓存();
    if (探针) { 探针.标('切换:清缓存后', { ...切换项, 待办: 待办快照() }); if (探针.切换后) 探针.切换后(); }
    同步倍率框(); 建投影(); 画(); 刷诊断();
    // 投影/视图属于持久化状态；以前切换投影没有落盘，刷新会退回上一次保存的投影。
    // 立即写而不是等 300ms 防抖：切完投影马上刷新也不能丢。
    void 立即保存();
  });

  /* ══ 图层 ══════════════════════════════════════ */

  function 同步顶栏() {
    const 有 = !!选中层;
    if (有) 写经度框(参数.经度); else 经度框.value = '';
    纬度框.value = 有 ? Number(参数.纬度.toFixed(6)) : '';
    角径框.value = 有 ? Number(参数.角径.toFixed(2)) : '';
    旋转框.value = 有 ? Number(参数.旋转).toFixed(2) : '';
    弯曲框.value = 有 ? Number(参数.弯曲.toFixed(2)) : '';
  }

  // 保多选=true 只给 切多选 用：Ctrl 加选/减选时不能把多选集合冲成一层。
  function 设当前层内部(id, 保多选 = false, 请求心 = true) {
    选中组 = null;
    const 层 = 图层表.find((x) => x.id === id) || null;
    if (层) 选中底图 = false;
    if (层) 自动选底图 = true;
    选中层 = 层;
    模型 = 层 ? 层.模型 : null;
    参数 = 层 ? 层.摆位 : 默认摆位();
    if (!保多选) {
      多选 = new Set(层 ? [层.id] : []);
      多选锚 = 层 ? 层.id : null;
    }
    // 只给「空图层」补默认角径；已有几何的层不能再被 8 这个出生值改写，否则重定心算出的角径会被冲掉。
    if (层 && !是图模型(层.模型) && (!参数.角径 || 参数.角径 === 8)
      && !层.模型.环.length && !层.模型.开线.length && !层.模型.注记.length
      && !(层.模型.地名 && 层.模型.地名.length)) {
      参数.角径 = Math.max(0.5, 层.模型.元.高 * 6);
    }
    设选中态(!!层, false);
    同步顶栏();
    画();
    刷诊断();
    刷图层列表();
    // 选中图层后也把原点归到实际 bbox 中心；请求自带 1s 节流，拖动/绘制中会延后。
    if (层 && 请求心) 请求重定心(层);
  }

  // 多选切换：加选时把该层设为当前层；减掉当前层时把当前层交给剩余选中里最后一个。
  // 画布 Ctrl 点击和图层行 Ctrl 点击都走这里，避免“集合改了、当前层还是被减掉那层”。
  function 切多选(id) {
    const 层 = 图层表.find((x) => x.id === id);
    if (!层) return;
    选中组 = null;
    选中底图 = false;
    if (多选.has(id)) {
      多选.delete(id);
      if (选中层 && 选中层.id === id) {
        const 剩 = [...多选];
        多选锚 = 剩.length ? 剩[剩.length - 1] : null;
        设当前层(剩.length ? 剩[剩.length - 1] : null, true);
      } else {
        刷图层列表();
      }
    } else {
      多选.add(id); 多选锚 = id;
      设当前层(id, true);
    }
  }

  // 取消所有选中：画布对象、图层、底图、多选一起清掉
  function 清空选中() {
    设选中态(false, false);
    选中层 = null; 模型 = null; 参数 = 默认摆位();
    多选 = new Set(); 多选锚 = null;
    选中组 = null;
    选中底图 = false; 选中底图项 = null; 自动选底图 = false;
    高亮链 = null; 高亮层 = null;
    同步顶栏(); 刷图层列表(); 画(); 刷诊断();
  }

  // 单一写入口：选中层是“当前层”的唯一真相；选中 布尔只表示画布选框是否生效。
  // 空白单击可以把它关掉，但切换工具时应能从仍存在的当前层恢复。
  function 设选中态(值, 重画 = true) {
    const 新 = !!值 && !!选中层;
    if (!新) 手柄 = null;
    if (选中 === 新) return false;
    选中 = 新;
    if (重画) 画();
    return true;
  }

  // 新层序号补最小空位：删掉中间层后，新建仍先补 L1 / 图层 1。
  // 同时避开已有 id 和「图层 N」名，避免两个层在列表里重名。
  function 下一个层号() {
    const 用 = new Set();
    for (const 层 of 图层表) {
      const id号 = /^L(\d+)$/.exec(String(层.id || ''));
      if (id号) 用.add(Number(id号[1]));
      const 名号 = /^图层\s*(\d+)$/.exec(String(层.名 || ''));
      if (名号) 用.add(Number(名号[1]));
    }
    let n = 1;
    while (用.has(n)) n++;
    return n;
  }

  /* ── 地点：一个点 + 文字，文字大小写进图层名 ── */
  // 大：*文*；小：-文-；中：文（若文本身带首尾 * - |，用 |文| 防止被误读）
  const 字号像素 = { 大: 16, 中: 13, 小: 10.5 };
  function 规整字号(号) {
    return 号 === '大' || 号 === '小' ? 号 : '中';
  }
  function 当前字号倍率() {
    return 规范字号倍率(全局设定 && 全局设定.字号);
  }
  function 基础字号像素(号) {
    return 字号像素[规整字号(号)] || 字号像素.中;
  }
  function 屏幕字号(号) {
    return 基础字号像素(号) * 当前字号倍率();
  }
  function 地名字体串(字号) {
    return '600 ' + 字号 + 'px "Noto Sans CJK SC", "Source Han Sans SC", system-ui, sans-serif';
  }
  function 地名文字字体(号) {
    return 地名字体串(屏幕字号(号));
  }
  // 文字测量按字体 + 文本缓存；地名排布、命中盒和绘制共用同一份结果。
  // 碰撞箱用 actualBoundingBox（真正的字形墨迹范围），不再用字号 em 框，
  // 否则会把文字上下的行距也算进去。
  let 地名量字上 = null;
  const 地名测量缓存 = new Map();
  function 地名测量(字体, 字号, 文) {
    const 键 = 字体 + '\n' + 文;
    const 已 = 地名测量缓存.get(键);
    if (已 !== undefined) return 已;
    if (!地名量字上) {
      const c = document.createElement('canvas');
      c.width = 1; c.height = 1;
      地名量字上 = c.getContext('2d');
      if (地名量字上) {
        地名量字上.textAlign = 'center';
        地名量字上.textBaseline = 'middle';
      }
    }
    let 测 = null;
    if (地名量字上) {
      地名量字上.font = 字体;
      测 = 地名量字上.measureText(文);
    }
    const 宽 = 测 && isFinite(测.width) ? 测.width : 0;
    let 左 = 测 && isFinite(测.actualBoundingBoxLeft) ? 测.actualBoundingBoxLeft : NaN;
    let 右 = 测 && isFinite(测.actualBoundingBoxRight) ? 测.actualBoundingBoxRight : NaN;
    let 上 = 测 && isFinite(测.actualBoundingBoxAscent) ? 测.actualBoundingBoxAscent : NaN;
    let 下 = 测 && isFinite(测.actualBoundingBoxDescent) ? 测.actualBoundingBoxDescent : NaN;
    if (!(左 >= 0 && 右 >= 0 && 左 + 右 > 0.01)) { 左 = 宽 / 2; 右 = 宽 / 2; }
    if (!(上 >= 0 && 下 >= 0 && 上 + 下 > 0.01)) { 上 = 字号 / 2; 下 = 字号 / 2; }
    const 结果 = { 宽, 左, 右, 上, 下 };
    if (地名测量缓存.size > 4096) 地名测量缓存.clear();
    地名测量缓存.set(键, 结果);
    return 结果;
  }
  function 地名碰撞边距(字号) {
    return Math.max(0.75, 字号 * 0.08);
  }
  // 地名文字以锚点为中心；命中盒按文字实际墨迹范围 + 少量描边/防贴边余量。
  function 地名文字盒(地, p) {
    const 文 = String((地 && 地.文) || '');
    if (!文 || !p) return null;
    const 字号 = 屏幕字号(地.号);
    const 字体 = 地名字体串(字号);
    const 测 = 地名测量(字体, 字号, 文);
    const 边 = 地名碰撞边距(字号);
    return [p[0] - 测.左 - 边, p[1] - 测.上 - 边, p[0] + 测.右 + 边, p[1] + 测.下 + 边];
  }

  // 一个地名标签的排布项：碰撞箱是文字实际墨迹包围盒（含少量余量）。
  function 建地名项(地, 锚, 字号, 层序, 地序, 层id) {
    const 文 = String(地 && 地.文 != null ? 地.文 : '');
    const 字体 = 地名字体串(字号);
    const 测 = 地名测量(字体, 字号, 文);
    const 边 = 地名碰撞边距(字号);
    return {
      地, 锚, 字号, 字体, 文, 文宽: 测.宽,
      左: 测.左 + 边, 右: 测.右 + 边,
      上: 测.上 + 边, 下: 测.下 + 边,
      层序, 地序, 层id,
      显示: false, cx: 锚[0], cy: 锚[1], 盒: null,
    };
  }

  // 线段→轴对齐盒的参数区间（t∈[0,1]，从文字中心到锚点）。
  function 线段过盒(cx, cy, ax, ay, 盒) {
    const dx = ax - cx, dy = ay - cy;
    let t0 = 0, t1 = 1;
    if (Math.abs(dx) < 1e-9) {
      if (cx <= 盒.x0 || cx >= 盒.x1) return null;
    } else {
      let a = (盒.x0 - cx) / dx, b = (盒.x1 - cx) / dx;
      if (a > b) { const t = a; a = b; b = t; }
      if (a > t0) t0 = a;
      if (b < t1) t1 = b;
      if (t0 >= t1) return null;
    }
    if (Math.abs(dy) < 1e-9) {
      if (cy <= 盒.y0 || cy >= 盒.y1) return null;
    } else {
      let a = (盒.y0 - cy) / dy, b = (盒.y1 - cy) / dy;
      if (a > b) { const t = a; a = b; b = t; }
      if (a > t0) t0 = a;
      if (b < t1) t1 = b;
      if (t0 >= t1) return null;
    }
    return [t0, t1];
  }
  function 减区间(段们, 区) {
    const a = 区[0], b = 区[1], 出 = [];
    for (const [s, e] of 段们) {
      if (b <= s || a >= e) { 出.push([s, e]); continue; }
      if (a > s) 出.push([s, Math.min(e, a)]);
      if (b < e) 出.push([Math.max(s, b), e]);
    }
    return 出.filter((x) => x[1] - x[0] > 1e-4);
  }

  // 给标签找位置：先试原位，再按半径从小到大一圈圈找；同半径里按固定角度顺序。
  // 碰撞箱互不相交，且不能完全跑出视口；找不到位置时不显示。
  function 排地名项(项们, 视宽, 视高, 选中层id) {
    const 序 = 项们.slice().sort((a, b) => {
      const a选 = a.层id === 选中层id ? 0 : 1, b选 = b.层id === 选中层id ? 0 : 1;
      if (a选 !== b选) return a选 - b选;
      if (Math.abs(a.字号 - b.字号) > 1e-6) return b.字号 - a.字号;
      if (a.层序 !== b.层序) return b.层序 - a.层序;
      return a.地序 - b.地序;
    });
    const 已放 = [];
    const 格 = new Map();
    const 格大 = 64;
    const 格键 = (ix, iy) => ix + '|' + iy;
    const 取桶 = (ix, iy, 建) => {
      const k = 格键(ix, iy);
      let a = 格.get(k);
      if (!a && 建) { a = []; 格.set(k, a); }
      return a;
    };
    const 相叠 = (盒) => {
      const x0 = Math.floor(盒.x0 / 格大), x1 = Math.floor(盒.x1 / 格大);
      const y0 = Math.floor(盒.y0 / 格大), y1 = Math.floor(盒.y1 / 格大);
      for (let ix = x0; ix <= x1; ix++) {
        for (let iy = y0; iy <= y1; iy++) {
          const a = 格.get(格键(ix, iy));
          if (!a) continue;
          for (const b of a) {
            if (盒.x0 < b.x1 && 盒.x1 > b.x0 && 盒.y0 < b.y1 && 盒.y1 > b.y0) return true;
          }
        }
      }
      return false;
    };
    const 记盒 = (盒) => {
      已放.push(盒);
      const x0 = Math.floor(盒.x0 / 格大), x1 = Math.floor(盒.x1 / 格大);
      const y0 = Math.floor(盒.y0 / 格大), y1 = Math.floor(盒.y1 / 格大);
      for (let ix = x0; ix <= x1; ix++) {
        for (let iy = y0; iy <= y1; iy++) 取桶(ix, iy, true).push(盒);
      }
    };
    const 试放 = (项, cx, cy) => {
      const x0 = cx - 项.左, x1 = cx + 项.右;
      const y0 = cy - 项.上, y1 = cy + 项.下;
      if (x1 <= 0 || x0 >= 视宽 || y1 <= 0 || y0 >= 视高) return null;
      const 盒 = { x0, y0, x1, y1 };
      return 相叠(盒) ? null : 盒;
    };
    for (const 项 of 序) {
      let 盒 = 试放(项, 项.锚[0], 项.锚[1]);
      if (盒) {
        项.cx = 项.锚[0]; 项.cy = 项.锚[1];
      } else {
        const 步 = Math.max(1.5, 项.字号 * 0.24);
        const 最大移距 = Math.max(72, 项.字号 * 9);
        const 角数 = 16;
        const 两π = Math.PI * 2;
        let 成 = null;
        for (let r = 步; r <= 最大移距 + 1e-6 && !成; r += 步) {
          for (let k = 0; k < 角数; k++) {
            const a = k * 两π / 角数;
            const cx = 项.锚[0] + Math.cos(a) * r;
            const cy = 项.锚[1] + Math.sin(a) * r;
            const 候 = 试放(项, cx, cy);
            if (候) { 成 = { cx, cy, 盒: 候 }; break; }
          }
        }
        if (成) { 项.cx = 成.cx; 项.cy = 成.cy; 盒 = 成.盒; }
      }
      if (盒) {
        项.盒 = 盒;
        项.显示 = true;
        记盒(盒);
      } else {
        项.显示 = false;
        项.盒 = null;
      }
    }
    const 按地 = new Map();
    for (const 项 of 项们) 按地.set(项.地, 项);
    return { 项们, 已放, 格, 格大, 按地 };
  }

  // 引线在碰撞箱内部的部分不画；同时避开其它已经放好的标签箱。
  function 地名引线片段们(项, 布局) {
    if (!项 || !项.盒 || !项.显示) return null;
    // 原位（未避让）不画引线；文字被挪开后，从文字墨迹包围盒的中心指向锚点。
    if (Math.hypot(项.cx - 项.锚[0], 项.cy - 项.锚[1]) < 0.05) return null;
    const cx = (项.盒.x0 + 项.盒.x1) / 2, cy = (项.盒.y0 + 项.盒.y1) / 2;
    const ax = 项.锚[0], ay = 项.锚[1];
    const dx = ax - cx, dy = ay - cy;
    if (Math.hypot(dx, dy) < 0.05) return null;
    let 段们 = [[0, 1]];
    const 盒集 = new Set([项.盒]);
    if (布局 && 布局.格 && 布局.格大 > 0) {
      const 格大 = 布局.格大;
      const x0 = Math.floor(Math.min(cx, ax) / 格大), x1 = Math.floor(Math.max(cx, ax) / 格大);
      const y0 = Math.floor(Math.min(cy, ay) / 格大), y1 = Math.floor(Math.max(cy, ay) / 格大);
      for (let ix = x0; ix <= x1; ix++) {
        for (let iy = y0; iy <= y1; iy++) {
          const a = 布局.格.get(ix + '|' + iy);
          if (a) for (const b of a) 盒集.add(b);
        }
      }
    } else if (布局 && 布局.已放) {
      for (const b of 布局.已放) 盒集.add(b);
    }
    for (const 盒 of 盒集) {
      const 区 = 线段过盒(cx, cy, ax, ay, 盒);
      if (!区) continue;
      段们 = 减区间(段们, 区);
      if (!段们.length) break;
    }
    if (!段们.length) return null;
    const 长 = Math.hypot(dx, dy);
    const 出 = [];
    for (const [s, e] of 段们) {
      if ((e - s) * 长 < 0.5) continue;
      出.push([cx + dx * s, cy + dy * s, cx + dx * e, cy + dy * e]);
    }
    return 出.length ? 出 : null;
  }

  function 地名锚点屏(模型, 参数, 地, 心经纬) {
    const 平面 = 地 && 地.点;
    if (!Array.isArray(平面) || !isFinite(平面[0]) || !isFinite(平面[1])) return null;
    const 缩 = Number(参数.角径) / Math.max(1e-9, 模型.元.高);
    const 弯 = 弯点(平面, 参数.弯曲, ...弯宽高(模型));
    const 经纬 = K.贴球面([弯], [参数.经度, 参数.纬度], 缩, -参数.旋转)[0];
    if (!经纬) return null;
    if (心经纬 && K.角距(心经纬, 经纬) > 90) return null;
    const p = 投影(投(经纬));
    return p && isFinite(p[0]) && isFinite(p[1]) ? p : null;
  }

  let 屏幕地名布局缓存 = null;
  function 屏幕地名签(宽, 高, 字倍, 选层id) {
    const 部 = [
      投影项.名, 视图.经度, 视图.纬度, 视图.倍率, 视图.转角 || 0,
      球四元数.join(','), 宽, 高, 投影代, 字倍, 选层id || '',
    ];
    for (const 层 of 图层表) {
      if (!层 || !层.可见 || !层.模型) continue;
      const 地们 = 层.模型.地名 || [];
      if (!地们.length) continue;
      const 摆 = 层.摆位 || {}, 元 = 层.模型.元 || {};
      部.push(层.id, 摆.经度, 摆.纬度, 摆.角径, 摆.旋转, 摆.弯曲, 元.宽, 元.高, 元.弯宽, 元.弯高, 地们.length);
      for (const 地 of 地们) {
        if (!地) { 部.push('-'); continue; }
        const q = 地.点;
        部.push(q ? q[0] : '', q ? q[1] : '', 地.文 == null ? '' : 地.文, 地.号 == null ? '' : 地.号);
      }
    }
    return 部.join('|');
  }
  function 屏幕地名布局(宽, 高) {
    if (!地名可见()) return null;
    const 字倍 = 当前字号倍率();
    const 选id = 选中层 ? 选中层.id : '';
    const 签 = 屏幕地名签(宽, 高, 字倍, 选id);
    if (屏幕地名布局缓存 && 屏幕地名布局缓存.签 === 签) return 屏幕地名布局缓存;
    const 项们 = [];
    const 心经纬 = 投影项.球 ? K.经纬(球心方向()) : null;
    for (let 层序 = 0; 层序 < 图层表.length; 层序++) {
      const 层 = 图层表[层序];
      if (!层 || !层.可见 || !层.模型) continue;
      const 地们 = 层.模型.地名 || [];
      if (!地们.length) continue;
      const 摆 = 层.摆位 || 默认摆位();
      for (let 地序 = 0; 地序 < 地们.length; 地序++) {
        const 地 = 地们[地序];
        const 文 = String(地 && 地.文 != null ? 地.文 : '');
        if (!文) continue;
        const 锚 = 地名锚点屏(层.模型, 摆, 地, 心经纬);
        if (!锚) continue;
        if (锚[1] < -40 || 锚[1] > 高 + 40 || 锚[0] < -360 || 锚[0] > 宽 + 360) continue;
        项们.push(建地名项(地, 锚, 屏幕字号(地.号), 层序, 地序, 层.id));
      }
    }
    const 排 = 排地名项(项们, 宽, 高, 选id);
    const 布局 = { 签, ...排 };
    屏幕地名布局缓存 = 布局;
    return 布局;
  }
  function 建导出地名布局(层们, 宽, 高, 字倍, 选层id) {
    const 项们 = [];
    const 心经纬 = 投影项.球 ? K.经纬(球心方向()) : null;
    for (let 层序 = 0; 层序 < 层们.length; 层序++) {
      const 层 = 层们[层序];
      if (!层 || !层.模型) continue;
      const 地们 = 层.模型.地名 || [];
      if (!地们.length) continue;
      const 摆 = 层.摆位 || 默认摆位();
      for (let 地序 = 0; 地序 < 地们.length; 地序++) {
        const 地 = 地们[地序];
        const 文 = String(地 && 地.文 != null ? 地.文 : '');
        if (!文) continue;
        const 锚 = 地名锚点屏(层.模型, 摆, 地, 心经纬);
        if (!锚) continue;
        const 字号 = 基础字号像素(地.号) * 字倍;
        if (!(字号 > 0)) continue;
        项们.push(建地名项(地, 锚, 字号, 层序, 地序, 层.id));
      }
    }
    return 排地名项(项们, 宽, 高, 选层id);
  }

  function 地点图层名(文, 号) {
    const 字 = String(文 == null ? '' : 文);
    const 大 = 规整字号(号);
    if (大 === '大') return '*' + 字 + '*';
    if (大 === '小') return '-' + 字 + '-';
    if (字.length >= 2) {
      const 首 = 字[0], 尾 = 字[字.length - 1];
      if ((首 === '*' && 尾 === '*') || (首 === '-' && 尾 === '-') || (首 === '|' && 尾 === '|')) {
        return '|' + 字 + '|';
      }
    }
    return 字;
  }

  function 解析地点名(名) {
    const 字 = String(名 == null ? '' : 名);
    if (字.length >= 2) {
      const 首 = 字[0], 尾 = 字[字.length - 1];
      if (首 === '|' && 尾 === '|') return { 文: 字.slice(1, -1), 号: '中' };
      if (首 === '*' && 尾 === '*') return { 文: 字.slice(1, -1), 号: '大' };
      if (首 === '-' && 尾 === '-') return { 文: 字.slice(1, -1), 号: '小' };
    }
    return { 文: 字, 号: '中' };
  }

  function 地点表(模) {
    if (!模) return [];
    if (!Array.isArray(模.地名)) 模.地名 = [];
    return 模.地名;
  }

  // 图层改名时把名字重新解析成「文字 + 字号」，同步到该层的全部地点。
  function 同步地点名(层) {
    const 表 = 层 && 层.模型 ? 地点表(层.模型) : [];
    if (!表.length) return null;
    const 解 = 解析地点名(层.名);
    for (const 地 of 表) {
      地.文 = 解.文;
      地.号 = 解.号;
    }
    return 解;
  }

  // 解析 → 建一层（导入一个对象就是一层，不分组）
  function 建层(名, 源, 解) {
    const 链 = (解 && 解.链) || [];
    // 解析器给的 面组 下标是「段集」下标（含开线）；建层会过滤掉开线，
    // 所以这里先压成「闭合环」下标，否则洞会指到别的环。
    const 闭号 = new Map();
    let 闭数 = 0;
    for (let i = 0; i < 链.length; i++) if (链[i].闭合) 闭号.set(i, 闭数++);
    const 面组 = [];
    for (const g of (解 && 解.面组) || []) {
      const 外 = 闭号.get(g.外);
      if (外 === undefined) continue;
      面组.push({ 外, 洞: (g.洞 || []).map((i) => 闭号.get(i)).filter((i) => i !== undefined) });
    }
    const n = 下一个层号();
    const 层名 = 名 || '图层 ' + n;
    const 层 = {
      id: 'L' + n,
      名: 层名,
      可见: true,
      透明: 1,
      明度: 1,
      源, 组: null,
      摆位: 默认摆位(),
      模型: {
        元: Object.assign({}, 解.元, { 名称: 层名 }),
        环: 链.filter((c) => c.闭合).map((c) => c.顶点),
        开线: 链.filter((c) => !c.闭合).map((c) => c.顶点),
        注记: ((解 && 解.注记点) || []).map((d) => d.坐标),
        地名: [],
        级色: { 环: [], 开线: [] },   // 每条线自己的颜色（null = 默认墨色）
        面组,                        // GeoJSON Polygon 的外环/洞关系；没有就是空数组
        不填环: true,                 // 导入的环只描边，不铺深色遮罩
      },
    };
    图层表.push(层);
    请求重定心(层, true);
    return 层;
  }

  // 造一个地点层（不加入图层表）；临时态用于地点工具输入期间，不写快照。
  function 造地点层(文, 号, 经, 纬, 临时 = false) {
    const n = 下一个层号();
    const 名 = 临时 ? ('新地点 ' + n) : 地点图层名(文, 号);
    const 层 = {
      id: 'L' + n,
      名,
      可见: true,
      透明: 1,
      明度: 1,
      源: null, 组: null,
      摆位: { ...默认摆位(), 经度: K.规范经度(经), 纬度: Math.max(-90, Math.min(90, 纬)) },
      模型: {
        元: { 宽: 1, 高: 1, 名称: 名 },
        环: [], 开线: [], 注记: [],
        地名: [{ 点: [0, 0], 文: 临时 ? '' : String(文), 号: 规整字号(号) }],
        级色: { 环: [], 开线: [] },
      },
    };
    if (临时) 层.临时 = true;
    return 层;
  }

  // 地点工具：先在鼠标位置问名称和字号，确认后建一个只有该地点的独立图层。
  // 图层落在点击处的经纬度，点写在模型原点，因此屏幕位置就是点击处。
  async function 新建地点(px, py) {
    const 经纬 = 反投([px, py]);
    if (!经纬 || !isFinite(经纬[0]) || !isFinite(经纬[1])) {
      错误提示('这里没有合适的地图坐标');
      return;
    }
    const 层 = 造地点层('', '中', 经纬[0], 经纬[1], true);
    图层表.push(层);
    刷图层列表(); 刷空态(); 画();
    const 解 = await 询问弹窗({
      题: '新建地点',
      输入: true,
      输入名: '地点名称',
      值: '',
      字号: true,
      号: '中',
      确定: '创建',
    });
    const 文 = 解 && 解.文 ? String(解.文).trim() : '';
    if (!文) {
      // 取消/空输入：把临时图层和点撤掉，不留历史。
      清层GPU(层.id);
      图层表 = 图层表.filter((l) => l !== 层);
      清命中缓存(); 清理失效引用();
      刷图层列表(); 刷空态(); 画(); 刷诊断();
      return;
    }
    const 号 = 规整字号(解.号);
    const 名 = 地点图层名(文, 号);
    delete 层.临时;
    层.名 = 名;
    层.模型.元.名称 = 名;
    层.模型.地名[0].文 = 文;
    层.模型.地名[0].号 = 号;
    标几何脏(层.模型);
    设当前层(层.id, false, false);
    记历史();
    刷空态();
    画(); 刷诊断();
  }

  function 载入模型(名, 源) {
    const 解 = K.解析geojson(源);
    const 层 = 建层(名, 源, 解);
    // 新对象落在当前视图中心，而不是世界原点
    层.摆位.经度 = K.规范经度(视图.经度);
    层.摆位.纬度 = Math.max(-90, Math.min(90, 视图.纬度));
    设当前层(层.id);
    记历史();
    刷空态();
  }

  async function 读文件(文件对象) {
    const 文 = await 文件对象.text();
    const json = JSON.parse(文);
    // 本工具导出的 geojson：要素属性里带 层/摆位，按原图层还原
    if (是否地图geojson(json)) { 应用geojson(json, 文件对象); return; }
    // 注意：参数 是指向「当前选中层」摆位的引用，导入时绝不能碰它，
    // 否则会把上一个已经摆好的对象挪到原点（用户报过这个 bug）。
    载入模型(取图层名(json, 文件对象), json);
  }

  // 导入对象优先用文件名（不含扩展名）当图层名；没有文件名才回退到
  // GeoJSON 顶层的 name / properties.name / properties.名称。
  function 取图层名(json, 文件对象) {
    const 文件名 = 去扩展名(文件对象 && 文件对象.name);
    if (文件名) return 文件名;
    const 属性 = (json && json.properties) || {};
    const 原名 = (json && json.name) || 属性.name || 属性.名称 || '';
    return 原名 ? String(原名) : '图层';
  }

  文件.addEventListener('change', async () => {
    const 们 = [...(文件.files || [])];
    if (!们.length) return;
    开浮窗(false);
    for (const f of 们) {
      try { await 读文件(f); } catch (错) { 错误提示('读不了：' + f.name); }
    }
    文件.value = '';   // 允许再次选同一批文件
  });

  /* ══ 导出 / 导入：工作包与 geojson ═════════════════════════ */
  // 工作包 = 单个 JSON：图层（几何/摆位/颜色/透明度）+ 视图/投影/主题 + 底图原图（base64）。
  // geojson = 标准 FeatureCollection，但每个要素带上 层/摆位 等属性，导入时能还原成原图层。

  const 工作文件 = document.getElementById('工作文件');
  const 导出工作钮 = document.getElementById('导出工作');
  const 导出Geo钮 = document.getElementById('导出geojson');
  const PNG面板 = document.getElementById('PNG面板');
  const PNG关 = document.getElementById('PNG关');
  const PNG题 = document.getElementById('PNG题');
  const PNG预览 = document.getElementById('PNG预览');
  const PNG宽 = document.getElementById('PNG宽');
  const PNG线宽 = document.getElementById('PNG线宽');
  const PNG导出 = document.getElementById('PNG导出');
  const 导出PNG钮 = document.getElementById('导出PNG钮');
  const 导出选中PNG钮 = document.getElementById('导出选中PNG钮');
  let PNG目标 = null;   // null=整幅世界；{层ids:[...]}=选中图层
  let PNG预览计时 = 0;
  const 清除画布钮 = document.getElementById('清除画布');

  function 时间戳() {
    const d = new Date();
    const 补 = (n) => String(n).padStart(2, '0');
    return String(d.getFullYear()) + 补(d.getMonth() + 1) + 补(d.getDate()) + '-' + 补(d.getHours()) + 补(d.getMinutes());
  }

  function 存文件(文, 类型, 名) {
    const blob = new Blob([文], { type: 类型 });
    const 址 = URL.createObjectURL(blob);
    const a = document.createElement('a');
    a.href = 址; a.download = 名;
    document.body.appendChild(a);
    a.click();
    a.remove();
    window.setTimeout(() => URL.revokeObjectURL(址), 4000);
  }

  function 转数据址(blob) {
    return new Promise((ok) => {
      const r = new FileReader();
      r.onload = () => ok(r.result);
      r.onerror = () => ok(null);
      r.readAsDataURL(blob);
    });
  }

  function 深拷贝(值) { return JSON.parse(JSON.stringify(值)); }

  function 是图模型(模型) {
    return !!(模型 && 模型.图键);
  }

  // 模型存进快照/工作包前必须剥掉运行时图片：JSON 不能序列化 HTMLImageElement
  function 模型存(m) {
    const c = 深拷贝(m);
    delete c.图;
    return c;
  }

  // 快照最终会立刻 JSON.stringify，不需要先深拷贝一份几何；只浅拷贝顶层并去掉图片。
  function 模型速存(m) {
    const c = Object.assign({}, m);
    delete c.图;
    return c;
  }

  function 解码图片(址) {
    return new Promise((ok, 坏) => {
      const 图 = new Image();
      图.onload = () => ok(图);
      图.onerror = () => 坏(new Error('图片解码失败'));
      图.src = 址;
    });
  }

  // 一个格子的四个角在弯曲/球面投影后一般不是平行四边形，
  // 所以拆成两个三角形分别做仿射贴图；每个三角形多裁 1.2px，盖住接缝。
  function 贴图三角(ctx, 图, 屏, 源, 图宽, 图高) {
    const [A, B, C] = 屏, [a, b, c] = 源;
    const s1x = b[0] - a[0], s1y = b[1] - a[1];
    const s2x = c[0] - a[0], s2y = c[1] - a[1];
    const p1x = B[0] - A[0], p1y = B[1] - A[1];
    const p2x = C[0] - A[0], p2y = C[1] - A[1];
    const det = s1x * s2y - s1y * s2x;
    if (Math.abs(det) < 1e-9) return;
    const a11 = (p1x * s2y - p2x * s1y) / det;
    const a12 = (-p1x * s2x + p2x * s1x) / det;
    const a21 = (p1y * s2y - p2y * s1y) / det;
    const a22 = (-p1y * s2x + p2y * s1x) / det;
    ctx.save();
    ctx.transform(a11, a21, a12, a22,
      A[0] - a11 * a[0] - a12 * a[1],
      A[1] - a21 * a[0] - a22 * a[1]);
    const cx = (a[0] + b[0] + c[0]) / 3, cy = (a[1] + b[1] + c[1]) / 3;
    const 胀 = 1.2;
    const 外 = (p) => {
      const dx = p[0] - cx, dy = p[1] - cy, 长 = Math.hypot(dx, dy) || 1;
      return [p[0] + dx / 长 * 胀, p[1] + dy / 长 * 胀];
    };
    const qa = 外(a), qb = 外(b), qc = 外(c);
    ctx.beginPath();
    ctx.moveTo(qa[0], qa[1]);
    ctx.lineTo(qb[0], qb[1]);
    ctx.lineTo(qc[0], qc[1]);
    ctx.closePath();
    ctx.clip();
    const x0 = Math.max(0, Math.floor(Math.min(a[0], b[0], c[0]) - 2));
    const y0 = Math.max(0, Math.floor(Math.min(a[1], b[1], c[1]) - 2));
    const x1 = Math.min(图宽, Math.ceil(Math.max(a[0], b[0], c[0]) + 2));
    const y1 = Math.min(图高, Math.ceil(Math.max(a[1], b[1], c[1]) + 2));
    if (x1 > x0 && y1 > y0) ctx.drawImage(图, x0, y0, x1 - x0, y1 - y0, x0, y0, x1 - x0, y1 - y0);
    ctx.restore();
  }

  // 网格切片贴图：每个格子的四个角先投到屏幕，再用两个三角形把对应图块贴上去。
  // 不能只贴一个大矩形——弯曲、旋转、球面投影都会让图片变成非矩形。
  function 画图片层(ctx, 层, 记形状) {
    const 图 = 模型 && 模型.图;
    if (!图) return;
    const 宽 = 模型.元.宽, 高 = 模型.元.高;
    if (!(宽 > 0) || !(高 > 0)) return;
    // 按角径分格：每格约 2°，否则大角径图片的每格弦线会明显偏离球面底图。
    const 缩 = Math.abs(Number(层.摆位 && 层.摆位.角径)) / Math.max(1e-9, 高);
    const 列 = Math.max(2, Math.min(128, Math.ceil(宽 * 缩 / 2)));
    const 行 = Math.max(2, Math.min(128, Math.ceil(高 * 缩 / 2)));
    const 图宽 = 图.naturalWidth || 图.width || 模型.元.图宽 || 1;
    const 图高 = 图.naturalHeight || 图.height || 模型.元.图高 || 1;
    if (!(图宽 > 0) || !(图高 > 0)) return;
    const 屏 = [];
    for (let j = 0; j <= 行; j++) {
      const 排 = [];
      for (let i = 0; i <= 列; i++) {
        const p = 平面到屏幕([-宽 / 2 + 宽 * i / 列, -高 / 2 + 高 * j / 行]);
        排.push(p && isFinite(p[0]) && isFinite(p[1]) ? p : null);
      }
      屏.push(排);
    }
    if (记形状) {
      const 边 = [];
      const 推 = (i, j) => { if (屏[j][i]) 边.push(屏[j][i]); };
      for (let i = 0; i <= 列; i++) 推(i, 0);
      for (let j = 1; j <= 行; j++) 推(列, j);
      for (let i = 列 - 1; i >= 0; i--) 推(i, 行);
      for (let j = 行 - 1; j >= 1; j--) 推(0, j);
      if (边.length >= 3) 屏幕形状.push({ 层: 层.id, 闭合: true, 点: 边 });
    }
    const 旧过滤 = ctx.filter;
    ctx.filter = 层.明度 === 1 ? 旧过滤 : 'brightness(' + (层.明度 || 1) + ')';
    ctx.imageSmoothingEnabled = true;
    if ('imageSmoothingQuality' in ctx) ctx.imageSmoothingQuality = 'high';
    const 接缝 = 投影项.球 ? 0 : Math.PI * 基准() * 视图.倍率;
    for (let j = 0; j < 行; j++) {
      for (let i = 0; i < 列; i++) {
        const p00 = 屏[j][i], p10 = 屏[j][i + 1], p01 = 屏[j + 1][i], p11 = 屏[j + 1][i + 1];
        if (!p00 || !p10 || !p01 || !p11) continue;
        let 跨 = false;
        if (接缝 > 0) {
          for (const 边 of [[p00, p10], [p10, p11], [p11, p01], [p01, p00]]) {
            if (Math.abs(边[0][0] - 边[1][0]) > 接缝 || Math.abs(边[0][1] - 边[1][1]) > 接缝) { 跨 = true; break; }
          }
        }
        if (跨) continue;
        const ux = p10[0] - p00[0], uy = p10[1] - p00[1];
        const vx = p01[0] - p00[0], vy = p01[1] - p00[1];
        const 面积 = ux * vy - uy * vx;
        if (Math.abs(面积) < 1e-5) continue;
        // 模型 y 向上、屏幕 y 向下；图片源坐标 y 向下。
        // j=0 是模型底边，必须取图片底边，否则整张图上下翻转。
        const sx = 图宽 * i / 列, sy = 图高 * (1 - (j + 1) / 行);
        const sw = 图宽 / 列, sh = 图高 / 行;
        const s00 = [sx, sy + sh], s10 = [sx + sw, sy + sh], s01 = [sx, sy], s11 = [sx + sw, sy];
        贴图三角(ctx, 图, [p00, p10, p11], [s00, s10, s11], 图宽, 图高);
        贴图三角(ctx, 图, [p00, p11, p01], [s00, s11, s01], 图宽, 图高);
      }
    }
    ctx.filter = 旧过滤;
  }

  let 补图任务 = null;
  function 补图层图() {
    if (补图任务) return 补图任务;
    补图任务 = (async () => {
      const 任务 = [];
      for (const 层 of 图层表) {
        const m = 层.模型;
        if (!是图模型(m) || m.图 || !m.图键) continue;
        任务.push((async () => {
          try {
            const 源 = await 库读(m.图键);
            if (!(源 instanceof Blob)) return;
            const 址 = URL.createObjectURL(源);
            try { m.图 = await 解码图片(址); } finally { URL.revokeObjectURL(址); }
          } catch (错) { console.error('图片恢复失败', 层.id, 错); }
        })());
      }
      if (任务.length) { await Promise.all(任务); 画(); }
    })().finally(() => { 补图任务 = null; });
    return 补图任务;
  }

  async function 导入图片(文件对象) {
    if (文件对象.size > 20 * 1024 * 1024) { 错误提示('图片超过 20MB：' + 文件对象.name); return; }
    if (!库.db) await 开库();
    const 址 = URL.createObjectURL(文件对象);
    let 图;
    try { 图 = await 解码图片(址); }
    catch (错) { 错误提示('图片读不了：' + 文件对象.name); return; }
    finally { URL.revokeObjectURL(址); }
    const 图宽 = 图.naturalWidth || 图.width, 图高 = 图.naturalHeight || 图.height;
    if (!(图宽 > 0) || !(图高 > 0)) { 错误提示('图片尺寸无效：' + 文件对象.name); return; }
    const n = 下一个层号();
    const id = 'L' + n;
    const 名 = ((文件对象.name || '图片').replace(/\.[^.]+$/, '') || '图片');
    const 层 = {
      id, 名, 可见: true, 透明: 1, 明度: 1, 源: null, 组: null,
      摆位: 默认摆位(),
      模型: {
        元: { 宽: 100 * 图宽 / 图高, 高: 100, 名称: 名, 图宽, 图高 },
        环: [], 开线: [], 注记: [], 地名: [], 级色: { 环: [], 开线: [] },
        图键: '图:' + id, 图,
      },
    };
    层.摆位.经度 = K.规范经度(视图.经度);
    层.摆位.纬度 = Math.max(-90, Math.min(90, 视图.纬度));
    await 库写(层.模型.图键, 文件对象);
    图层表.push(层);
    设当前层(层.id);
    记历史();
    刷空态();
  }

  const 图片文件 = document.getElementById('图片文件');
  if (图片文件) 图片文件.addEventListener('change', async () => {
    const 们 = [...(图片文件.files || [])];
    if (!们.length) return;
    开浮窗(false);
    for (const f of 们) {
      try { await 导入图片(f); } catch (错) { 错误提示('图片读不了：' + f.name); }
    }
    图片文件.value = '';
  });

  function 层包(l) {
    return {
      id: l.id, 名: l.名,
      可见: l.可见 !== false,
      透明: isFinite(l.透明) ? l.透明 : 1,
      明度: isFinite(l.明度) ? l.明度 : 1,
      面: !!l.面,
      组: l.组 || null,
      摆位: { 经度: l.摆位.经度, 纬度: l.摆位.纬度, 角径: l.摆位.角径, 旋转: l.摆位.旋转, 弯曲: l.摆位.弯曲 },
      模型: 模型存(l.模型),
    };
  }

  async function 生成工作包() {
    if (!库.db) await 开库();
    const 底图们 = [];
    if (window.底图 && window.底图.取源) {
      for (const it of window.底图.项列表()) {
        const 源 = window.底图.取源(it.id);
        if (!源) continue;
        const 数据 = await 转数据址(源);
        if (!数据) continue;
        底图们.push({
          id: it.id, 名: it.名, 可见: it.可见,
          透明: it.透明度, 明度: it.明度,
          图宽: it.图宽, 图高: it.图高,
          类型: 源.type || 'image/png', 数据,
        });
      }
    }
    const 图层们 = [];
    for (const l of 图层表) {
      const 项 = 层包(l);
      if (是图模型(l.模型) && l.模型.图键) {
        const 源 = await 库读(l.模型.图键);
        if (源 instanceof Blob) 项.图 = { 类型: 源.type || 'image/png', 数据: await 转数据址(源) };
      }
      图层们.push(项);
    }
    return {
      格式: 'awuwa-map-work', 版本: 1,
      导出时间: new Date().toISOString(),
      投影: 投影项.名,
      视图: { 经度: 视图.经度, 纬度: 视图.纬度, 倍率: 视图.倍率 },
      主题: document.documentElement.dataset.theme || 'sepia',
      洋葱皮: !!洋葱皮,
      选中: 选中层 ? 选中层.id : null,
      图层: 图层们,
      组们: 图层组们.map((g) => ({ id: g.id, 名: g.名, 收起: !!g.收起, 透明: g.透明 == null ? 1 : g.透明, 明度: g.明度 == null ? 1 : g.明度, 统一: !!g.统一 })),
      底图: 底图们,
      地形: 地形导出(),
    };
  }

  async function 应用工作包(包) {
    if (!包 || 包.格式 !== 'awuwa-map-work' || !Array.isArray(包.图层)) throw new Error('不是地图工具的工作包');
    地形导入(包.地形);
    // 重新替换整个工作：先清掉现有底图（项与缓存图）
    if (window.底图) {
      for (const it of window.底图.项列表()) {
        window.底图.删除(it.id);
        await 库写('底图:' + it.id, null);
      }
    }
    for (const l of 图层表) 清层GPU(l.id);
    图层组们 = Array.isArray(包.组们) ? 包.组们.filter((g) => g && g.id).map((g) => ({
      id: String(g.id), 名: String(g.名 || '分组'), 收起: !!g.收起,
      透明: isFinite(g.透明) ? Math.max(0, Math.min(1, g.透明)) : 1,
      明度: isFinite(g.明度) ? g.明度 : 1,
      统一: !!g.统一,
    })) : [];
    const 包组ids = new Set(图层组们.map((g) => g.id));
    图层表 = 包.图层.map((l, i) => {
      const 模型 = 深拷贝(l.模型 || {});
      模型.元 = 模型.元 || { 宽: 1, 高: 1, 名称: l.名 };
      模型.环 = 模型.环 || []; 模型.开线 = 模型.开线 || []; 模型.注记 = 模型.注记 || []; 模型.地名 = 模型.地名 || [];
      模型.级色 = 模型.级色 || { 环: [], 开线: [] };
      delete 模型.图;
      return {
        id: l.id || ('L' + (i + 1)),
        名: l.名 || ('图层 ' + (i + 1)),
        可见: l.可见 !== false,
        透明: isFinite(l.透明) ? l.透明 : 1,
        明度: isFinite(l.明度) ? l.明度 : 1,
        面: !!l.面, 源: null,
        组: 包组ids.has(l.组) ? l.组 : null,
        摆位: Object.assign(默认摆位(), l.摆位 || {}),
        模型,
      };
    });
    重整图层表();
    迁移组统一值(图层组们, 图层表);
    层号 = 图层表.reduce((m, l) => Math.max(m, Number(String(l.id).replace(/^L/, '')) || 0), 0) + 1;

    // 重整图层表 会按组重排，不能再用 包.图层[i] 对应的 图层表[i] 取层；
    // 否则前几张图片会被贴到重排后最前面的未分组面/名称层上。按 id 绑定。
    const 层按id = new Map(图层表.map((l) => [l.id, l]));
    for (const 项 of 包.图层) {
      const 层 = 项 && 层按id.get(项.id);
      if (!项 || !层 || !项.图 || !项.图.数据) continue;
      try {
        const 图 = await (await fetch(项.图.数据)).blob();
        const 键 = 层.模型.图键 || ('图:' + 层.id);
        await 库写(键, 图);
        const 址 = URL.createObjectURL(图);
        try { 层.模型.图 = await 解码图片(址); } finally { URL.revokeObjectURL(址); }
        层.模型.图键 = 键;
      } catch (错) { console.error('工作包图片恢复失败', 项.id, 错); }
    }

    选中底图 = false; 选中底图项 = null; 多选 = new Set(); 多选锚 = null;
    底图层.id = 'BG'; 底图层.可见 = true; 底图层.透明 = 0.7; 底图层.明度 = 1;
    if (window.底图 && (包.底图 || []).length) {
      window.底图.初始化(底图画布);
      for (const it of 包.底图) {
        try {
          const 图 = await (await fetch(it.数据)).blob();
          const nid = window.底图.新建(it.名, it.id);
          await window.底图.设图(图, nid);
          window.底图.设透明度(isFinite(it.透明) ? it.透明 : 0.7, nid);
          window.底图.设明度(isFinite(it.明度) ? it.明度 : 1, nid);
          window.底图.设可见(it.可见 !== false, nid);
          await 库写('底图:' + nid, 图);
        } catch (错) { console.error('工作包底图恢复失败', it.id, 错); }
      }
      const 末 = 包.底图[包.底图.length - 1];
      if (末) {
        window.底图.选取(末.id);
        底图层.id = 末.id; 底图层.可见 = 末.可见 !== false;
        底图层.透明 = isFinite(末.透明) ? 末.透明 : 0.7;
        底图层.明度 = isFinite(末.明度) ? 末.明度 : 1;
      }
    }
    存底图栈();

    if (包.投影) {
      const 项 = 投影表.find((x) => x.名 === 包.投影);
      if (项) { 投影项 = 项; 投影选择.value = 项.名; }
    }
    if (包.视图) {
      视图.经度 = isFinite(包.视图.经度) ? 包.视图.经度 : 视图.经度;
      视图.纬度 = isFinite(包.视图.纬度) ? 包.视图.纬度 : 视图.纬度;
      视图.倍率 = isFinite(包.视图.倍率) ? 包.视图.倍率 : 视图.倍率;
    }
    if (投影项.球) 设球中心(视图.经度, 视图.纬度);
    洋葱皮 = !!包.洋葱皮;
    应用主题(包.主题 || 'sepia');
    // 工作包会整体换掉投影和视图；平面缓存必须一起清，不能沿用载入前的比例。
    清平面缓存();
    建投影(); 同步倍率框();
    const 选 = 包.选中 && 图层表.some((l) => l.id === 包.选中) ? 包.选中 : (图层表.length ? 图层表[图层表.length - 1].id : null);
    设当前层(选);
    清命中缓存(); 清理失效引用();
    刷图层列表(); 刷空态(); 画(); 刷诊断();
    重置历史(); 保存();
  }

  function 是否地图geojson(json) {
    return !!(json && json.type === 'FeatureCollection' && json.properties
      && json.properties.格式 === 'awuwa-map-geojson' && Array.isArray(json.features));
  }

  function 层到经纬(层, 点) {
    const 缩 = 层.摆位.角径 / Math.max(1e-9, 层.模型.元.高);
    const 弯 = 弯点(点, 层.摆位.弯曲, ...弯宽高(层.模型));
    const 经纬 = K.贴球面([弯], [层.摆位.经度, 层.摆位.纬度], 缩, -层.摆位.旋转)[0];
    return [Number(经纬[0].toFixed(6)), Number(经纬[1].toFixed(6))];
  }

  // 只层 非空时只导这一层；序固定 0，单层文件单独导入不会带出全表顺序。
  function 生成geojson(只层 = null) {
    const 要素 = [], 目录 = [];
    for (let 序 = 0; 序 < 图层表.length; 序++) {
      const 层 = 图层表[序];
      if (只层 && 层 !== 只层) continue;
      if (是图模型(层.模型)) continue;
      const 出序 = 只层 ? 0 : 序;
      // geojson 是给外部用的真实经纬度，带上本初子午线偏移；
      // 画布内部和 PNG 仍用未偏移的经度，所以导出图片不变。
      const 摆位 = {
        经度: 显示经度值(层.摆位.经度), 纬度: 层.摆位.纬度,
        角径: 层.摆位.角径, 旋转: 层.摆位.旋转, 弯曲: 层.摆位.弯曲,
      };
      const 头 = {
        层: 层.id, 名: 层.名, 序: 出序,
        可见: 层.可见 !== false,
        透明: isFinite(层.透明) ? 层.透明 : 1,
        明度: isFinite(层.明度) ? 层.明度 : 1,
        面: !!层.面, 填充: 层.模型.填充 || null,
        摆位, 宽: 层.模型.元.宽, 高: 层.模型.元.高,
        弯宽: 层.模型.元.弯宽 || 层.模型.元.宽, 弯高: 层.模型.元.弯高 || 层.模型.元.高,
      };
      目录.push(头);
      const 到用户经纬 = (经纬) => [显示经度值(经纬[0]), 经纬[1]];
      const 环到经纬 = (环) => {
        const 经纬 = (环 || []).map((p) => 到用户经纬(层到经纬(层, p)));
        if (经纬.length < 3) return null;
        const 首 = 经纬[0], 末 = 经纬[经纬.length - 1];
        if (首[0] !== 末[0] || 首[1] !== 末[1]) 经纬.push([首[0], 首[1]]);
        return 经纬;
      };
      // 有 面组 的层按组导出：一个带洞面就是一个 Polygon，coordinates=[外环,...洞]。
      // 老层没有 面组，仍然一个环一个 Polygon（保持旧文件格式）。
      if (Array.isArray(层.模型.面组) && 层.模型.面组.length) {
        const 组们 = 取面组(层.模型);
        for (let gi = 0; gi < 组们.length; gi++) {
          const 组 = 组们[gi];
          const 外 = 环到经纬(层.模型.环[组.外]);
          if (!外) continue;
          const 洞 = [];
          for (const i of 组.洞 || []) {
            const 经纬 = 环到经纬(层.模型.环[i]);
            if (经纬) 洞.push(经纬);
          }
          要素.push({
            type: 'Feature',
            properties: Object.assign({}, 头, {
              类: '环', 号: 组.外, 组: gi,
              色: (层.模型.级色 && 层.模型.级色.环 && 层.模型.级色.环[组.外]) || null,
              环色: (组.洞 || []).map((i) => (层.模型.级色 && 层.模型.级色.环 && 层.模型.级色.环[i]) || null),
            }),
            geometry: { type: 'Polygon', coordinates: [外, ...洞] },
          });
        }
      } else {
        for (let i = 0; i < 层.模型.环.length; i++) {
          const 经纬 = 环到经纬(层.模型.环[i]);
          if (!经纬) continue;
          要素.push({
            type: 'Feature',
            properties: Object.assign({}, 头, { 类: '环', 号: i, 色: (层.模型.级色 && 层.模型.级色.环 && 层.模型.级色.环[i]) || null }),
            geometry: { type: 'Polygon', coordinates: [经纬] },
          });
        }
      }
      for (let i = 0; i < 层.模型.开线.length; i++) {
        const 经纬 = 层.模型.开线[i].map((p) => 到用户经纬(层到经纬(层, p)));
        if (经纬.length < 2) continue;
        要素.push({
          type: 'Feature',
          properties: Object.assign({}, 头, { 类: '开线', 号: i, 色: (层.模型.级色 && 层.模型.级色.开线 && 层.模型.级色.开线[i]) || null }),
          geometry: { type: 'LineString', coordinates: 经纬 },
        });
      }
      for (const p of 层.模型.注记) {
        要素.push({
          type: 'Feature',
          properties: Object.assign({}, 头, { 类: '注记' }),
          geometry: { type: 'Point', coordinates: 到用户经纬(层到经纬(层, p)) },
        });
      }
      for (const 地 of (层.模型.地名 || [])) {
        if (!地 || !Array.isArray(地.点)) continue;
        要素.push({
          type: 'Feature',
          properties: Object.assign({}, 头, { 类: '地点', 文: 地.文 || '', 号: 规整字号(地.号) }),
          geometry: { type: 'Point', coordinates: 到用户经纬(层到经纬(层, 地.点)) },
        });
      }
    }
    return {
      type: 'FeatureCollection',
      properties: { 格式: 'awuwa-map-geojson', 版本: 1, 投影: 投影项.名, 图层: 目录 },
      features: 要素,
    };
  }

  function 有矢量对象(层) {
    const m = 层 && 层.模型;
    return !!(m && !是图模型(m) && (
      (m.环 && m.环.length) || (m.开线 && m.开线.length)
      || (m.注记 && m.注记.length) || (m.地名 && m.地名.length)
    ));
  }

  function 导出单层geojson(层) {
    if (!有矢量对象(层)) { 错误提示('这一层没有可导出的矢量对象'); return; }
    const fc = 生成geojson(层);
    if (!fc.features.length) { 错误提示('这一层没有可导出的几何'); return; }
    const 名 = String(层.名 || '图层').replace(/[\\/:*?"<>|]/g, '_').trim() || '图层';
    存文件(JSON.stringify(fc), 'application/geo+json', 名 + '.geojson');
  }

  function 应用geojson(json, 文件对象 = null) {
    const 文件基名 = 去扩展名(文件对象 && 文件对象.name);
    const 组 = new Map();
    for (const f of json.features) {
      const p = f.properties || {};
      if (!p.层 || !p.摆位) continue;
      if (!组.has(p.层)) 组.set(p.层, []);
      组.get(p.层).push(f);
    }
    const 层们 = [];
    for (const [id, 要们] of 组) {
      const 头 = 要们[0].properties || {};
      const 宽 = isFinite(头.宽) && 头.宽 > 0 ? 头.宽 : 1;
      const 高 = isFinite(头.高) && 头.高 > 0 ? 头.高 : 1;
      const 弯宽 = isFinite(头.弯宽) && 头.弯宽 > 0 ? 头.弯宽 : 宽;
      const 弯高 = isFinite(头.弯高) && 头.弯高 > 0 ? 头.弯高 : 高;
      const 摆位 = Object.assign(默认摆位(), 头.摆位 || {});
      if (!isFinite(摆位.角径) || 摆位.角径 <= 0) 摆位.角径 = Math.max(0.5, 高 * 6);
      // geojson 里的经度是用户经度；内部仍按画面坐标摆放。
      摆位.经度 = 内部经度值(摆位.经度);
      const 缩 = 摆位.角径 / Math.max(1e-9, 高);
      const 逆 = (c) => {
        const 平面 = K.反贴球面([内部经度值(c[0]), c[1]], [摆位.经度, 摆位.纬度], 缩, -摆位.旋转);
        return 反弯点(平面, 摆位.弯曲, 弯宽, 弯高);
      };
      const 模型 = { 元: { 宽, 高, 弯宽, 弯高, 名称: 头.名 || id }, 环: [], 开线: [], 注记: [], 地名: [], 级色: { 环: [], 开线: [] } };
      if (头.面 && 头.填充) 模型.填充 = 头.填充;
      else 模型.不填环 = true;
      const 环们 = [], 线们 = [], 注记们 = [], 地名们 = [], 组们 = [];
      for (const f of 要们) {
        const p = f.properties || {}, g = f.geometry || {};
        if (p.类 === '地点' || (g.type === 'Point' && typeof p.文 === 'string')) {
          if (Array.isArray(g.coordinates)) 地名们.push({ 点: 逆(g.coordinates), 文: String(p.文 || ''), 号: 规整字号(p.号) });
        } else if (p.类 === '注记' || g.type === 'Point') {
          if (Array.isArray(g.coordinates)) 注记们.push(逆(g.coordinates));
        } else if (g.type === 'Polygon') {
          // 一个 GeoJSON Polygon 就是一个面：第 0 环是外环，其余环是洞。
          // 旧导出器把每个环单独写成一个 Polygon，那时每个组只有外环，行为不变。
          let 本组 = null;
          for (const 环 of (g.coordinates || [])) {
            const 点们 = 环.map(逆);
            if (点们.length > 1) {
              const a = 点们[0], b = 点们[点们.length - 1];
              if (Math.hypot(a[0] - b[0], a[1] - b[1]) < 1e-7) 点们.pop();
            }
            if (点们.length < 3) continue;
            const 号 = 环们.length;
            环们.push({ 点: 点们, 色: p.色 || null });
            if (!本组) 本组 = { 外: 号, 洞: [] };
            else 本组.洞.push(号);
          }
          if (本组) 组们.push(本组);
        } else if (g.type === 'LineString') {
          const 点们 = (g.coordinates || []).map(逆);
          if (点们.length >= 2) 线们.push({ 点: 点们, 色: p.色 || null });
        } else if (g.type === 'MultiLineString') {
          for (const 段 of (g.coordinates || [])) {
            const 点们 = 段.map(逆);
            if (点们.length >= 2) 线们.push({ 点: 点们, 色: p.色 || null });
          }
        }
      }
      for (const x of 环们) { 模型.环.push(x.点); 模型.级色.环.push(x.色); }
      for (const x of 线们) { 模型.开线.push(x.点); 模型.级色.开线.push(x.色); }
      模型.注记 = 注记们;
      模型.地名 = 地名们;
      if (组们.length) 模型.面组 = 组们;
      层们.push({
        id, 名: (组.size === 1 && 文件基名) ? 文件基名 : (头.名 || id), 序: isFinite(头.序) ? 头.序 : 层们.length,
        可见: 头.可见 !== false,
        透明: isFinite(头.透明) ? 头.透明 : 1,
        明度: isFinite(头.明度) ? 头.明度 : 1,
        面: !!头.面, 源: null, 组: null, 摆位, 模型,
      });
    }
    层们.sort((a, b) => a.序 - b.序);
    let 末 = null;
    for (const l of 层们) {
      if (图层表.some((x) => x.id === l.id)) l.id = 'L' + 下一个层号();
      图层表.push({ id: l.id, 名: l.名, 可见: l.可见, 透明: l.透明, 明度: l.明度, 面: l.面, 源: null, 组: null, 摆位: l.摆位, 模型: l.模型 });
      末 = l.id;
    }
    if (末) 设当前层(末);
    记历史(); 刷空态();
    return 层们.length;
  }

  /* ══ 导出 PNG：整幅世界、透明背景、可见矢量图层 ═══════════ */
  // 不复用屏幕上的 画立即()，因为它会带选中框、底图和编辑辅助覆盖层；
  // 这里按导出尺寸重建投影，画图层里的环/开线/地名，并按全局设定补经纬网；
  // 孤立点（注记）是编辑辅助，不进 PNG。
  // 整幅平面导出按投影自身“世界轮廓”的长宽比定画布高度，再用 fitExtent
  // 不留白地铺满。等距/摩尔威德正好是 2:1；平等地球、罗宾逊略有出入；
  // 墨卡托是正方形。这样导出的地图外沿不会被 0.94 缩进或投影比例差
  // 留出一圈透明边，重新导入时图像边缘就是地图边缘。
  const 导出世界比缓存 = new Map();
  function 导出世界比(项) {
    const 已 = 导出世界比缓存.get(项.名);
    if (已) return 已;
    const p = 项.造().scale(1).translate([0, 0]);
    const b = d3.geoPath(p).bounds({ type: 'Sphere' });
    const 宽 = b[1][0] - b[0][0], 高 = b[1][1] - b[0][1];
    const 比 = 宽 > 0 && 高 > 0 ? 高 / 宽 : 0.5;
    导出世界比缓存.set(项.名, 比);
    return 比;
  }
  function 导出世界高(宽) {
    return 投影项.球 ? 宽 : Math.max(1, Math.round(宽 * 导出世界比(投影项)));
  }

  function 建导出投影(宽, 高) {
    if (投影项.球) {
      return 投影项.造()
        .scale(0.42 * Math.min(宽, 高))
        .rotate([0, 0, 0])
        .translate([宽 / 2, 高 / 2])
        .clipAngle(90);
    }
    const p = 投影项.造();
    // 向外多铺 1px：世界轮廓正好压在画布边缘时，抗锯齿不会在四边
    // 留下一圈半透明/全透明的细边。
    p.fitExtent([[-1, -1], [宽 + 1, 高 + 1]], { type: 'Sphere' });
    return p;
  }

  function 可导出层(层) {
    const m = 层 && 层.模型;
    if (!m) return false;
    if (是图模型(m)) return !!m.图;
    // PNG 不画孤立注记点；只有注记的层不算可导出内容。
    return !!((m.环 && m.环.length) || (m.开线 && m.开线.length) || (m.地名 && m.地名.length));
  }

  function 是面导出层(层) {
    const m = 层 && 层.模型;
    // 没有填充色的 Polygon 只是描边对象；线宽默认 0 会导出空白，所以不按“面默认不描边”处理。
    return !!(m && !是图模型(m) && m.填充);
  }

  // 选中对象导出：先量出它在当前投影下的屏幕范围，再在输出尺寸里等比裁切。
  // 这里只量几何和地点圆点；文字按额外留白处理，避免为了精确量字而重复排版。
  function 选中导出框(层们) {
    if (!投影) return null;
    const 旧模型 = 模型, 旧参数 = 参数;
    let x0 = Infinity, y0 = Infinity, x1 = -Infinity, y1 = -Infinity;
    const 收 = (p) => {
      if (!p || !isFinite(p[0]) || !isFinite(p[1])) return;
      if (p[0] < x0) x0 = p[0]; if (p[0] > x1) x1 = p[0];
      if (p[1] < y0) y0 = p[1]; if (p[1] > y1) y1 = p[1];
    };
    const 到屏 = (经纬) => {
      const p = 投影(投(经纬));
      return p && isFinite(p[0]) && isFinite(p[1]) ? p : null;
    };
    try {
      for (const 层 of 层们) {
        if (!层 || !层.模型) continue;
        模型 = 层.模型;
        参数 = 层.摆位;
        if (是图模型(模型)) {
          const 宽 = Number(模型.元 && 模型.元.宽), 高 = Number(模型.元 && 模型.元.高);
          if (!(宽 > 0) || !(高 > 0)) continue;
          const 缩 = Math.abs(Number(参数.角径)) / Math.max(1e-9, 高);
          const 列 = Math.max(2, Math.min(32, Math.ceil(宽 * 缩 / 4)));
          const 行 = Math.max(2, Math.min(32, Math.ceil(高 * 缩 / 4)));
          for (let j = 0; j <= 行; j++) {
            for (let i = 0; i <= 列; i++) {
              收(平面到屏幕([-宽 / 2 + 宽 * i / 列, -高 / 2 + 高 * j / 行]));
            }
          }
          continue;
        }
        for (const 链 of (模型.环 || [])) {
          if (!Array.isArray(链) || 链.length < 3) continue;
          for (const 段 of 切片(加密链(链, true))) {
            if (段.点.length < 3) continue;
            const 屏 = 段.点.map(到屏);
            if (屏.some((q) => !q)) continue;
            for (const 片 of 拆接缝(屏)) for (const p of 片) 收(p);
          }
        }
        for (const 链 of (模型.开线 || [])) {
          if (!Array.isArray(链) || 链.length < 2) continue;
          for (const 段 of 切片(加密链(链, false))) {
            if (段.点.length < 2) continue;
            const 屏 = 段.点.map(到屏);
            if (屏.some((q) => !q)) continue;
            for (const 片 of 拆接缝(屏)) for (const p of 片) 收(p);
          }
        }
        const 缩 = 参数.角径 / Math.max(1e-9, 模型.元.高);
        const 心经纬 = 投影项.球 ? K.经纬(球心方向()) : null;
        for (const 地 of (模型.地名 || [])) {
          const 点 = 地 && 地.点;
          if (!Array.isArray(点)) continue;
          const 弯 = 弯点(点, 层.摆位.弯曲, ...弯宽高(模型));
          const 经纬 = K.贴球面([弯], [层.摆位.经度, 层.摆位.纬度], 缩, -层.摆位.旋转)[0];
          if (心经纬 && K.角距(心经纬, 经纬) > 90) continue;
          const p = 到屏(经纬);
          收(p);
          const 文 = String(地.文 == null ? '' : 地.文);
          if (p && 文) {
            const 倍 = 当前字号倍率();
            const 字号 = 基础字号像素(地.号) * 倍;
            收([p[0] + 6 * 倍 + 文.length * 字号 * 0.62, p[1] + 字号]);
          }
        }
      }
    } finally {
      模型 = 旧模型;
      参数 = 旧参数;
    }
    if (!isFinite(x0) || !isFinite(y0) || !isFinite(x1) || !isFinite(y1)) return null;
    return [x0, y0, x1, y1];
  }

  function 选中对象中心(层们) {
    let x = 0, y = 0, z = 0, n = 0, 首 = null;
    for (const 层 of 层们) {
      const 摆 = 层 && 层.摆位;
      if (!摆) continue;
      const v = K.向量(Number(摆.经度) || 0, Number(摆.纬度) || 0);
      if (!首) 首 = v;
      x += v[0]; y += v[1]; z += v[2]; n++;
    }
    if (!n || !首) return [0, 0];
    const 长 = Math.hypot(x, y, z);
    return 长 < 1e-7 ? K.经纬(首) : K.经纬([x / 长, y / 长, z / 长]);
  }

  function 准备选中导出(层们, 宽, 线宽) {
    const 旧投影 = 投影, 旧经 = 视图.经度, 旧纬 = 视图.纬度;
    const 旧转 = 视图.转角 || 0, 旧球 = 球四元数.slice();
    const 旧基准 = 基准(), 旧球基准 = 球基准(), 旧倍 = 视图.倍率;
    let 新球 = null;
    try {
      // 选中对象无论当前地球仪转到哪里，都重新以对象中心为正面，
      // 并把滚转归零；这样导出的图形北朝上，且不受当前视角影响。
      if (投影项.球) {
        设球中心(...选中对象中心(层们));
        视图.转角 = 0;
        建投影();
        新球 = 球四元数.slice();
      }
      const 框 = 选中导出框(层们);
      if (!框 || !投影) return null;
      const 线 = Math.max(0, Math.min(100, Number(线宽) || 0));
      const 框宽 = Math.max(1e-6, 框[2] - 框[0]);
      const 框高 = Math.max(1e-6, 框[3] - 框[1]);
      const 留白 = Math.min(Math.floor(宽 / 4), Math.max(8, Math.ceil(线 * 2 + 6), Math.ceil(宽 * 0.012)));
      const 内宽 = Math.max(1, 宽 - 留白 * 2);
      let 缩 = 内宽 / 框宽;
      let 高 = Math.max(1, Math.round(框高 * 缩 + 留白 * 2));
      if (高 > 16384) {
        缩 = Math.max(1e-9, (16384 - 留白 * 2) / 框高);
        高 = 16384;
      }
      return { 框, 缩, 留白, 高, 基础投影: 投影, 旧基准, 旧球基准, 旧倍, 新球 };
    } finally {
      投影 = 旧投影;
      球四元数 = 旧球;
      视图.经度 = 旧经;
      视图.纬度 = 旧纬;
      视图.转角 = 旧转;
    }
  }

  function 导出画布(宽, 线宽, 选项 = null) {
    const 选层们 = 选项 && Array.isArray(选项.层们)
      ? 选项.层们.filter(可导出层)
      : null;
    const 选模式 = !!选层们;
    if (选模式 && !选层们.length) return null;
    // 导出字号以「屏幕显示宽」为基准：整幅导出按输出宽/显示宽缩放，
    // 选中对象导出再乘上当前显示裁切所用的缩放，避免导出宽越大字相对越大。
    const 屏幕宽 = Math.max(1, Number(尺寸()[0]) || 1);
    // 整幅导出在内部固定按 1× 重建，但地名是否显示要先按当前屏幕倍率决定；
    // 选中导出则按它自己的放大倍率决定。
    const 当前地名可见 = 地名可见();
    const 准备 = 选模式 ? 准备选中导出(选层们, 宽, 线宽) : null;
    if (选模式 && !准备) return null;
    const 高 = 选模式 ? 准备.高 : 导出世界高(宽);
    const 布 = document.createElement('canvas');
    布.width = 宽;
    布.height = 高;
    const ctx = 布.getContext('2d');
    if (!ctx) return 布;
    ctx.clearRect(0, 0, 宽, 高);
    ctx.lineJoin = 'round';
    ctx.lineCap = 'round';

    const 旧投影 = 投影, 旧模型 = 模型, 旧参数 = 参数;
    const 旧经 = 视图.经度, 旧纬 = 视图.纬度, 旧倍 = 视图.倍率;
    const 旧转 = 视图.转角 || 0, 旧球 = 球四元数.slice();
    const 旧尺寸 = 尺寸, 旧基准 = 基准, 旧球基准 = 球基准;
    const 旧球面导出基 = 球面导出基, 旧球面导出变 = 球面导出变换, 旧球面导出签 = 球面导出签;
    const 线 = Math.max(0, Math.min(100, Number(线宽) || 0));
    let 画过底图 = false;
    try {
      if (选模式) {
        const 基 = 准备.基础投影;
        投影 = (经纬) => {
          const p = 基(经纬);
          if (!p || !isFinite(p[0]) || !isFinite(p[1])) return p;
          return [
            (p[0] - 准备.框[0]) * 准备.缩 + 准备.留白,
            (p[1] - 准备.框[1]) * 准备.缩 + 准备.留白,
          ];
        };
        尺寸 = () => [宽, 高];
        基准 = () => 准备.旧基准;
        球基准 = () => 准备.旧球基准;
        视图.倍率 = 准备.旧倍 * 准备.缩;
        // 用对象中心、无滚转的姿态导出；屏幕上的当前地球仪朝向不影响成品。
        if (准备.新球) 球四元数 = 准备.新球.slice();
        视图.转角 = 0;
        球面导出基 = 准备.基础投影;
        球面导出变换 = [
          准备.缩,
          -准备.框[0] * 准备.缩 + 准备.留白,
          -准备.框[1] * 准备.缩 + 准备.留白,
        ];
        球面导出签 = 球面导出变换.join('|');
      } else {
        投影 = 建导出投影(宽, 高);
        视图.经度 = 0;
        视图.纬度 = 0;
        视图.倍率 = 1;
        视图.转角 = 0;
        if (投影项.球) 球四元数 = [1, 0, 0, 0];
        尺寸 = () => [宽, 高];
        基准 = () => 投影.scale();
        球基准 = () => 0.42 * Math.min(宽, 高);
        球面导出基 = null;
        球面导出变换 = null;
        球面导出签 = '';
      }

      // 经纬网和屏幕共用同一个全局可见性/层序设定。底图先铺，网格仍在底图之上、
      // 面/线/地名之下；最上层则等所有图层画完后再补。选中导出用基础投影 +
      // 与图层相同的显示裁切仿射变换，不能把普通函数直接交给 d3.geoPath。
      const 网层 = 规范网层(全局设定.网层);
      const 画网 = 网层 !== '关' && !探针跳过.网;
      // 网格线宽按输出像素/显示像素缩放，和整幅导出一致；选中导出虽然对
      // 几何做了裁切放大，网格线本身不跟着放大成粗带。
      const 网格输出宽 = Math.max(0.35, 0.8 * (宽 / 屏幕宽));
      const 画本帧导出网 = () => {
        if (选模式) {
          ctx.save();
          ctx.transform(
            准备.缩, 0, 0, 准备.缩,
            -准备.框[0] * 准备.缩 + 准备.留白,
            -准备.框[1] * 准备.缩 + 准备.留白,
          );
          画导出经纬网(ctx, 准备.基础投影, 网格输出宽 / 准备.缩);
          ctx.restore();
        } else {
          画导出经纬网(ctx, 投影, 网格输出宽);
        }
      };

      // 底图铺在最底层。直接复用页面里的画底图()：它按当前投影生成网格，
      // 所以平面 2:1 和地球仪当前视图都能得到和屏幕上一致的底图。
      if (!选模式 && window.底图 && 底图.项列表 && 底图.项列表().some((it) => it.可见 && it.有图)) {
        const 旧底宽 = 底图画布.width, 旧底高 = 底图画布.height;
        try {
          底图画布.width = 宽;
          底图画布.height = 高;
          画底图(宽, 高);
          ctx.globalAlpha = 1;
          ctx.drawImage(底图画布, 0, 0, 宽, 高);
          画过底图 = true;
        } finally {
          底图画布.width = 旧底宽;
          底图画布.height = 旧底高;
        }
      }

      // 最下层：底图之后、所有矢量图层之前。
      if (画网 && 网层 === '底') 画本帧导出网();

      const 到屏 = (经纬) => {
        const q = 投影(投(经纬));
        return q && isFinite(q[0]) && isFinite(q[1]) ? q : null;
      };

      const 层们 = 选模式 ? 选层们 : 图层表;
      const 导出字倍 = 当前字号倍率() * (选模式 ? 准备.缩 : 宽 / 屏幕宽);
      const 导出地名可见 = 选模式 ? 地名可见() : 当前地名可见;
      const 导出地名层们 = 选模式 ? 层们 : 层们.filter((l) => l && l.可见);
      const 导出地名布局 = 导出地名可见
        ? 建导出地名布局(导出地名层们, 宽, 高, 导出字倍, 选中层 ? 选中层.id : '')
        : null;
      for (const 层 of 层们) {
        if (!选模式 && !层.可见) continue;
        模型 = 层.模型;
        参数 = 层.摆位;
        const 层透明 = isFinite(层.透明) ? 层.透明 : 1;
        const 墨 = 调明度(配色.墨, 层.明度 || 1);

        if (是图模型(模型)) {
          ctx.globalAlpha = 层透明;
          画图片层(ctx, 层, false);
          continue;
        }

        let 组填负责 = false;
        if (模型.填充 && 模型.环.length && !投影项.球) {
          // 平面导出和屏幕一致：按面组填，旧层按每环一组；
          // 问题组走 d3 球面裁剪，正常组走整环屏快速路径。
          ctx.globalAlpha = 层透明;
          组填负责 = 画面组填充(ctx, 模型, 到屏, 模型.填充, null, 层);
        } else if (模型.填充 && 模型.面组 && 模型.面组.length) {
          ctx.globalAlpha = 层透明;
          画面组填充(ctx, 模型, 到屏, 模型.填充, null, 层);
        }

        for (let 环号 = 0; 环号 < 模型.环.length; 环号++) {
          const 链 = 模型.环[环号];
          const 线色 = (模型.级色 && 模型.级色.环 && 模型.级色.环[环号]) || 墨;
          if (链.length < 3) continue;
          for (const 段 of 切片(加密链(链, true))) {
            if (段.点.length < 3) continue;
            const 屏 = 段.点.map(到屏);
            if (屏.some((q) => !q)) continue;
            const 片们 = 拆接缝(屏);
            const 整环 = 片们.length === 1;
            for (const 片 of 片们) {
              if (片.length < 2) continue;
              ctx.beginPath();
              ctx.moveTo(片[0][0], 片[0][1]);
              for (let i = 1; i < 片.length; i++) ctx.lineTo(片[i][0], 片[i][1]);
              if (整环) ctx.closePath();
              if (!组填负责 && 段.完整 && 整环 && 模型.填充 && !(模型.面组 && 模型.面组.length)) {
                ctx.globalAlpha = 层透明;
                ctx.fillStyle = 模型.填充;
                ctx.fill();
              }
              if (线 > 0) {
                ctx.globalAlpha = 层透明;
                ctx.strokeStyle = 线色;
                ctx.lineWidth = 线;
                ctx.stroke();
              }
            }
          }
        }

        for (let 线号 = 0; 线号 < 模型.开线.length; 线号++) {
          const 链 = 模型.开线[线号];
          const 线色 = (模型.级色 && 模型.级色.开线 && 模型.级色.开线[线号]) || 墨;
          if (链.length < 2) continue;
          for (const 段 of 切片(加密链(链, false))) {
            if (段.点.length < 2) continue;
            const 屏 = 段.点.map(到屏);
            if (屏.some((q) => !q)) continue;
            for (const 片 of 拆接缝(屏)) {
              if (片.length < 2) continue;
              if (!(线 > 0)) continue;
              ctx.beginPath();
              ctx.moveTo(片[0][0], 片[0][1]);
              for (let i = 1; i < 片.length; i++) ctx.lineTo(片[i][0], 片[i][1]);
              ctx.globalAlpha = 层透明;
              ctx.strokeStyle = 线色;
              ctx.lineWidth = 线;
              ctx.stroke();
            }
          }
        }

        // 地点标签是地图内容，要进 PNG；孤立注记点仍只是编辑辅助，不进成品。
        // 低倍率隐藏规则与屏幕一致；避让排布也与屏幕同一套算法，按导出字号/尺寸换算。
        const 地名们 = 模型.地名 || [];
        if (地名们.length && 导出地名可见 && 导出地名布局) {
          ctx.save();
          ctx.textAlign = 'center';
          ctx.textBaseline = 'middle';
          ctx.lineJoin = 'round';
          ctx.globalAlpha = 层透明 * 0.65;
          ctx.strokeStyle = 墨;
          ctx.lineCap = 'round';
          for (const 地 of 地名们) {
            const 项 = 导出地名布局.按地.get(地);
            if (!项 || !项.显示) continue;
            const 段们 = 地名引线片段们(项, 导出地名布局);
            if (!段们) continue;
            ctx.lineWidth = Math.max(1, 项.字号 * 0.08);
            for (const 段 of 段们) {
              ctx.beginPath();
              ctx.moveTo(段[0], 段[1]);
              ctx.lineTo(段[2], 段[3]);
              ctx.stroke();
            }
          }
          ctx.globalAlpha = 层透明;
          for (const 地 of 地名们) {
            const 项 = 导出地名布局.按地.get(地);
            if (!项 || !项.显示) continue;
            ctx.globalAlpha = 层透明;
            ctx.font = 项.字体;
            ctx.strokeStyle = 'rgba(243, 243, 243, 0.92)';
            ctx.lineWidth = Math.max(1, 项.字号 * 0.22);
            ctx.strokeText(项.文, 项.cx, 项.cy);
            ctx.fillStyle = 墨;
            ctx.fillText(项.文, 项.cx, 项.cy);
          }
          ctx.restore();
        }
      }
      // 最上层：所有面、线、地名之后补网格，与屏幕 `网层=顶` 一致。
      if (画网 && 网层 === '顶') 画本帧导出网();
    } finally {
      投影 = 旧投影;
      模型 = 旧模型;
      参数 = 旧参数;
      视图.经度 = 旧经;
      视图.纬度 = 旧纬;
      视图.倍率 = 旧倍;
      视图.转角 = 旧转;
      球四元数 = 旧球;
      尺寸 = 旧尺寸;
      基准 = 旧基准;
      球基准 = 旧球基准;
      球面导出基 = 旧球面导出基;
      球面导出变换 = 旧球面导出变;
      球面导出签 = 旧球面导出签;
    }
    if (画过底图) 画();   // 临时改过 GL 画布尺寸，恢复后重绘屏幕
    return 布;
  }

  function 存PNG布(布, 名) {
    if (!布) { 错误提示('当前视图下没有可导出的内容'); return; }
    布.toBlob((blob) => {
      if (!blob) { 错误提示('PNG 生成失败'); return; }
      存文件(blob, 'image/png', 名);
    }, 'image/png');
  }

  function 安全文件名(值) {
    return String(值 || '图层').replace(/[\\/:*?"<>|]/g, '_').trim() || '图层';
  }

  function 导出PNG图(宽, 线宽) {
    存PNG布(导出画布(宽, 线宽), 'awuwa-世界-' + 时间戳() + '.png');
  }

  function 导出选中PNG图(层们, 宽, 线宽) {
    const 布 = 导出画布(宽, 线宽, { 层们 });
    if (!布) { 错误提示('当前视图下没有可导出的选中内容'); return; }
    const 名 = 层们.length === 1
      ? 安全文件名(层们[0].名)
      : '选中' + 层们.length + '层';
    存PNG布(布, 'awuwa-' + 名 + '-' + 时间戳() + '.png');
  }
  if (工作文件) 工作文件.addEventListener('change', async () => {
    const f = 工作文件.files && 工作文件.files[0];
    if (!f) return;
    开浮窗(false);
    try {
      const 包 = JSON.parse(await f.text());
      await 应用工作包(包);
    } catch (错) {
      错误提示('工作包读不了：' + 错.message);
    }
    工作文件.value = '';
  });

  if (导出工作钮) 导出工作钮.addEventListener('click', async () => {
    try {
      const 包 = await 生成工作包();
      存文件(JSON.stringify(包), 'application/json', 'awuwa-工作-' + 时间戳() + '.json');
      开浮窗(false);
    } catch (错) { 错误提示('导出失败：' + 错.message); }
  });

  if (导出Geo钮) 导出Geo钮.addEventListener('click', () => {
    const fc = 生成geojson();
    if (!fc.features.length) { 错误提示('还没有可导出的图层'); return; }
    存文件(JSON.stringify(fc), 'application/geo+json', 'awuwa-地图-' + 时间戳() + '.geojson');
    开浮窗(false);
  });

  /* PNG 导出：面板只收集宽度与「最终 PNG 像素」线宽 */

  function 当前导出选中层们() {
    const 源 = 多选.size > 1
      ? 图层表.filter((l) => 多选.has(l.id))
      : (选中层 ? [选中层] : []);
    return 源.filter(可导出层);
  }

  function PNG目标层们() {
    if (!PNG目标) return null;
    return PNG目标.层ids
      .map((id) => 图层表.find((l) => l.id === id))
      .filter(可导出层);
  }

  function 清PNG预览() {
    if (!PNG预览) return;
    const ctx = PNG预览.getContext('2d');
    if (ctx) ctx.clearRect(0, 0, PNG预览.width, PNG预览.height);
  }

  function 刷PNG预览() {
    if (!PNG预览) return;
    const 宽 = Math.round(Math.max(256, Math.min(16384, Number(PNG宽 && PNG宽.value) || 4096)));
    const 线 = Math.max(0, Math.min(100, Number(PNG线宽 && PNG线宽.value)));
    const 预览宽 = Math.max(160, Math.min(480, 宽));
    const 预览线 = 线 > 0 ? Math.max(1, 线 * 预览宽 / 宽) : 0;
    const 层们 = PNG目标 ? PNG目标层们() : null;
    if (PNG目标 && !层们.length) { 清PNG预览(); return; }
    let 布 = null;
    try {
      布 = 导出画布(预览宽, 预览线, 层们 ? { 层们 } : null);
    } catch (错) {
      清PNG预览();
      return;
    }
    if (!布) { 清PNG预览(); return; }
    PNG预览.width = 布.width;
    PNG预览.height = 布.height;
    const ctx = PNG预览.getContext('2d');
    if (!ctx) return;
    ctx.clearRect(0, 0, 布.width, 布.height);
    ctx.drawImage(布, 0, 0);
  }

  function 排PNG预览() {
    if (PNG预览计时) clearTimeout(PNG预览计时);
    PNG预览计时 = setTimeout(() => {
      PNG预览计时 = 0;
      if (PNG面板 && !PNG面板.hidden) 刷PNG预览();
    }, 120);
  }

  function 打开PNG面板(层们 = null) {
    开浮窗(false);
    const 有目标 = 层们 !== null && 层们 !== undefined;
    const 选 = 有目标 ? (层们 || []).filter(可导出层) : [];
    if (有目标 && !选.length) { 错误提示('选中的图层没有可导出的内容'); return; }
    PNG目标 = 选.length ? { 层ids: 选.map((l) => l.id) } : null;
    const 面只 = 选.length > 0 && 选.every(是面导出层);
    if (PNG题) {
      PNG题.textContent = !选.length
        ? '导出世界 PNG'
        : (选.length === 1 ? '导出「' + 选[0].名 + '」PNG' : '导出选中的 ' + 选.length + ' 层 PNG');
    }
    if (PNG线宽) PNG线宽.value = 选.length ? (面只 ? '0' : '4') : '4';
    if (PNG宽 && !Number(PNG宽.value)) PNG宽.value = '4096';
    if (PNG面板) PNG面板.hidden = false;
    排PNG预览();
  }

  if (导出PNG钮) 导出PNG钮.addEventListener('click', () => {
    打开PNG面板(null);
  });
  if (导出选中PNG钮) 导出选中PNG钮.addEventListener('click', () => {
    打开PNG面板(当前导出选中层们());
  });
  if (PNG关) PNG关.addEventListener('click', () => {
    if (PNG预览计时) { clearTimeout(PNG预览计时); PNG预览计时 = 0; }
    if (PNG面板) PNG面板.hidden = true;
  });
  if (PNG宽) PNG宽.addEventListener('input', 排PNG预览);
  if (PNG线宽) PNG线宽.addEventListener('input', 排PNG预览);
  if (PNG导出) PNG导出.addEventListener('click', () => {
    const 宽 = Math.round(Math.max(256, Math.min(16384, Number(PNG宽 && PNG宽.value) || 4096)));
    const 线 = Math.max(0, Math.min(100, Number(PNG线宽 && PNG线宽.value)));
    if (PNG目标) {
      const 层们 = PNG目标.层ids
        .map((id) => 图层表.find((l) => l.id === id))
        .filter(可导出层);
      if (!层们.length) { 错误提示('选中的图层已经没有可导出的内容'); return; }
      if (PNG面板) PNG面板.hidden = true;
      导出选中PNG图(层们, 宽, 线);
      return;
    }
    const 有内容 = 图层表.some((l) => l.可见 && 可导出层(l));
    const 有底图 = window.底图 && 底图.项列表 && 底图.项列表().some((it) => it.可见 && it.有图);
    if (!有内容 && !有底图) { 错误提示('还没有可见的图层或底图'); return; }
    if (PNG面板) PNG面板.hidden = true;
    导出PNG图(宽, 线);
  });

  // 清除画布：图层、分组、底图及其 IndexedDB 图片一起清掉。
  // 这是不可撤销的破坏性操作，所以不仅二次确认，还要把历史栈重置为空。
  async function 清除画布内容() {
    const 底图们 = (window.底图 && window.底图.项列表) ? window.底图.项列表() : [];
    if (!图层表.length && !图层组们.length && !底图们.length) {
      错误提示('画布已经是空的');
      return;
    }
    const 层数 = 图层表.length, 组数 = 图层组们.length, 底图数 = 底图们.length;
    const 明细 = [];
    if (层数) 明细.push(层数 + ' 个图层');
    if (组数) 明细.push(组数 + ' 个分组');
    if (底图数) 明细.push(底图数 + ' 张底图');
    const 行 = await 询问弹窗({
      题: '清除画布',
      文: '确定清除画布上的所有内容吗？\n将删除 ' + 明细.join('、') + '。\n此操作无法撤销。',
      确定: '清除',
      危险: true,
    });
    if (!行) return;

    // 先把所有会异步回写的状态停掉，避免清空后橡皮/重定心又把旧层写回来。
    if (重定心计时) { clearTimeout(重定心计时); 重定心计时 = 0; }
    重定心待.clear();
    清排擦();
    擦按下 = false; 擦除指针 = null;
    拖拽 = null; 指针 = null;
    绘制态 = null; 绘制悬停 = null; 绘指针 = null;
    合并.键 = ''; 合并.时 = 0;
    关调色板(); 关配色浮窗();
    关层右键(); 关组右键(); 组菜单组 = null;
    清面遮罩(false); 清线遮罩(false);
    高亮链 = null; 高亮层 = null;

    // 图片层的图键是图层私有的，随层一起清；底图另有 底图: 键。
    const 图键们 = 图层表
      .filter((l) => l.模型 && l.模型.图键)
      .map((l) => l.模型.图键);
    for (const l of 图层表) 清层GPU(l.id);
    图层表 = [];
    图层组们 = [];
    层号 = 1;

    if (window.底图) {
      for (const it of 底图们) window.底图.删除(it.id);
    }
    选中底图 = false; 选中底图项 = null; 自动选底图 = false;
    底图层.id = 'BG'; 底图层.可见 = true; 底图层.透明 = 0.7; 底图层.明度 = 1;

    清空选中();
    清命中缓存();
    清理失效引用();
    重置历史();

    if (!库.db) await 开库();
    await Promise.all([
      ...图键们.map((键) => 库删(键)),
      ...底图们.map((it) => 库删('底图:' + it.id)),
      库写('底图栈', []),
      库删('底图'),
    ]);
    await 立即保存();
    if (PNG面板) PNG面板.hidden = true;
    刷空态(); 刷图层列表(); 画(); 刷诊断();
  }

  if (清除画布钮) 清除画布钮.addEventListener('click', () => {
    开浮窗(false);
    void 清除画布内容().catch((错) => 错误提示('清除失败：' + 错.message));
  });

  window.__导出 = {
    生成工作包, 应用工作包, 生成geojson, 应用geojson, 是否地图geojson,
    单层: (id) => { const 层 = 图层表.find((x) => x.id === id); return 层 ? 生成geojson(层) : null; },
    取图层: () => 深拷贝(图层表),
    图片: (源) => 导入图片(源), 补图: 补图层图,
    PNG: (宽 = 4096, 线宽 = 4) => 导出画布(宽, 线宽).toDataURL('image/png'),
    PNG选中: (ids, 宽 = 4096, 线宽 = 0) => {
      const 层们 = (ids || []).map((id) => 图层表.find((x) => x.id === id)).filter(可导出层);
      const 布 = 导出画布(宽, 线宽, { 层们 });
      return 布 ? 布.toDataURL('image/png') : null;
    },
  };
  window.__绘制 = {
    态: () => (绘制态 ? JSON.parse(JSON.stringify(绘制态)) : null),
    设态: (值) => { 绘制态 = 值 ? JSON.parse(JSON.stringify(值)) : null; 画(); },
    取模型: () => 模型,
    快照, 恢复快照, 重绑绘制态, 提交环, 找路径, 收束闭环,
    绑定: () => {
      const 起 = 绘制态 && 绘制态.起;
      return { 有: !!起, 链在: !!(起 && 起.链 && 模型 && 模型.开线.includes(起.链)), 位: 起 && 起.位, 点: 起 && 起.点, 链: 起 && 起.链 };
    },
  };


  window.addEventListener('resize', () => 适配());
  window.addEventListener('blur', () => { if (绘制态) 重绑绘制态(); });
  if (window.ResizeObserver) new ResizeObserver(() => 适配()).observe(舞台);

  /* ══ 对外接口（探针用） ════════════════════════════════ */

  window.__内核 = {
    载入: (路径) => fetch(路径).then((r) => r.json()).then((json) => { 载入模型(路径.split('/').pop().replace('.geojson', ''), json); return true; }),
    载入文本: (文, 名) => { 载入模型(名 || '手输', JSON.parse(文)); return true; },
    载入底图: (源) => 载入底图源(源),
    设投影: (序号或名) => {
      const 旧名 = 投影项.名, 旧倍率 = 视图.倍率;
      投影项 = typeof 序号或名 === 'number' ? 投影表[序号或名] : (投影表.find((x) => x.名 === 序号或名) || 投影表[0]);
      if (投影项.球) { 设球中心(视图.经度, 视图.纬度); 视图.倍率 = 1; } else { 视图.倍率 = 1; }
      投影选择.value = 投影项.名;
      const 切换项 = 记切换(旧名, 投影项.名, 旧倍率, 视图.倍率);
      清平面缓存();
      if (探针) { 探针.标('切换:清缓存后', { ...切换项, 待办: 待办快照() }); if (探针.切换后) 探针.切换后(); }
      同步倍率框(); 建投影(); 画(); 刷诊断();
      return 投影项.名;
    },
    取投影名: () => 投影项.名,
    设视图: (值) => {
      if (值.经度 !== undefined) 视图.经度 = K.规范经度(值.经度);
      if (值.纬度 !== undefined) 视图.纬度 = Math.max(-90, Math.min(90, 值.纬度));
      if (值.倍率 !== undefined) 视图.倍率 = Math.min(4000, Math.max(0.05, 值.倍率));
      if (投影项.球) 设球中心(视图.经度, 视图.纬度);
      同步倍率框(); 建投影(); 画(); 刷诊断();
    },
    取视图: () => {
      const [宽, 高] = 尺寸();
      const 心 = 反投([宽 / 2, 高 / 2]);
      return { 经度: 视图.经度, 纬度: 视图.纬度, 倍率: 视图.倍率, 屏幕中心: 心 };
    },
    设参数: (值) => {
      for (const 名 of ['经度', '纬度', '角径', '旋转', '弯曲']) if (值[名] !== undefined) 设参数值(名, 值[名]);
      写经度框(参数.经度); 纬度框.value = 参数.纬度;
      角径框.value = Number(参数.角径).toFixed(2); 旋转框.value = Number(参数.旋转).toFixed(2);
      弯曲框.value = Number(参数.弯曲).toFixed(0);
      画(); 刷诊断();
    },
    取参数: () => ({ ...参数 }),
    // 给探针/调试用：把模型坐标里的一点按当前弯曲折出来
    // 调试用：某经纬度落在画布上的像素位置
    屏位置: (经, 纬) => 投影(投([经, 纬])),
    模型位置: (点) => 平面到屏幕(点),
    弯点: (点) => (模型 ? 弯点(点, 参数.弯曲, ...弯宽高(模型)) : null),
    取模型: () => (模型 ? { 元: 模型.元, 环数: 模型.环.length, 开线数: 模型.开线.length, 注记数: 模型.注记.length, 地名数: (模型.地名 || []).length } : null),
    取几何: () => (模型 ? { 环: 模型.环, 开线: 模型.开线 } : null),
    诊断: () => (模型 ? 模型.元 : null),
    // 探针用：扫描画布找一个「命中图形」的像素点
    取选中: () => 选中,
    取手柄: () => 手柄,
    刷空态: () => { 刷空态(); return true; },
    找命中: () => {
      const [宽, 高] = 尺寸();
      for (let y = 20; y < 高; y += 4) for (let x = 20; x < 宽; x += 4) if (在图形上(x, y)) return [x, y];
      return null;
    },
  };

  /* ══ 图层面板、撤销、本地缓存 ══════════════════════════════════════ */

  const 图层钮 = document.getElementById('图层钮');
  const 图层面板 = document.getElementById('图层面板');
  const 层列表 = document.getElementById('层列表');
  const 层新建 = document.getElementById('层新建');
  const 层新建组 = document.getElementById('层新建组');
  const 透视滑 = document.getElementById('透视滑');
  const 透视值 = document.getElementById('透视值');
  const 明度滑 = document.getElementById('明度滑');
  const 明度值 = document.getElementById('明度值');
  const 层右键 = document.getElementById('层右键');
  const 组右键 = document.getElementById('组右键');
  const 网页弹窗 = document.getElementById('网页弹窗');
  const 网页弹窗框 = document.getElementById('网页弹窗框');
  const 网页弹窗题 = document.getElementById('网页弹窗题');
  const 网页弹窗文 = document.getElementById('网页弹窗文');
  const 网页弹窗输入行 = document.getElementById('网页弹窗输入行');
  const 网页弹窗输入名 = 网页弹窗输入行 ? 网页弹窗输入行.querySelector('.网页弹窗输入名') : null;
  const 网页弹窗输入 = document.getElementById('网页弹窗输入');
  const 网页弹窗字号行 = document.getElementById('网页弹窗字号行');
  const 网页弹窗字号 = document.getElementById('网页弹窗字号');
  const 网页弹窗字号钮们 = 网页弹窗字号 ? [...网页弹窗字号.querySelectorAll('[data-字]')] : [];
  const 网页弹窗取消 = document.getElementById('网页弹窗取消');
  const 网页弹窗确定 = document.getElementById('网页弹窗确定');
  let 弹窗请求 = null;
  const 洋葱皮钮 = document.getElementById('洋葱皮');
  const 层搜索钮 = document.getElementById('层搜索');
  const 层搜索行 = document.getElementById('层搜索行');
  const 层搜索框 = document.getElementById('层搜索框');
  let 层搜索开 = false;
  let 层搜索词 = '';
  const 绘图钮 = document.getElementById('绘图钮');
  const 绘图面板 = document.getElementById('绘图面板');
  let 工具 = '选择';
  function 工具序号() {
    return { 选择: 0, 顶点: 1, 线: 2, 面: 3, 绘制: 4, 擦除: 5, 地点: 6, 测距: 7 }[工具] ?? 99;
  }
  let 测距点们 = [];       // [[经度, 纬度], ...]；临时测量，不进图层/历史
  let 面拖拽 = null;        // 面工具：{ 起点:[x,y], 点们:[[x,y], ...], 加选:boolean, 拖动:boolean }
  let 线套索 = null;        // 线工具空白处拖动：{ 起点:[x,y], 点们:[[x,y], ...], 加选:boolean, 拖动:boolean }
  let 选择按下 = null;      // 选择工具按在对象上：等松开才是点击选择；先移动才是拖动
  let 套索待画 = 0;
  let 套索已画 = 0;         // 覆盖层已经画到点们[套索已画-1]，拖动时只补新段
  let 套索画长 = 0;         // 覆盖层已画路径的屏幕长度，用来接续虚线相位
  let 套索实色 = null;      // 诊断：实际落进覆盖层的像素，用来区分“设色错”还是“显示被换色”
  let 多选 = new Set();
  let 多选锚 = null;
  let 绘制态 = null;      // 正在拉的折线：{ 链: [[x,y], ...] }
  let 绘指针 = null;      // 鼠标在画布上的位置（引线跟随）
  let 绘制悬停 = null;    // 鼠标附近的顶点，用于放大提示
  let 高亮链 = null;      // 线工具选中的那一条（模型里的顶点数组）
  let 高亮层 = null;      // 它属于哪一层

  // 底图也当成一层（最底下那一层）；它没有 geojson，只有显示属性
  const 底图层 = { id: 'BG', 名: '底图', 可见: true, 透明: 0.7, 明度: 1 };
  let 选中底图项 = null;
  let 选中底图 = false;
  let 选中组 = null;       // 图层组也可是当前目标：组级透明/明度乘到成员上
  let 自动选底图 = true;   // 清空选中后置 false，避免刷新列表时又把最后一张底图选回去

  function 弹窗开着() {
    return !!(网页弹窗 && !网页弹窗.hidden);
  }

  function 设弹窗字号(号) {
    const 值 = 号 === '大' || 号 === '小' ? 号 : '中';
    for (const 钮 of 网页弹窗字号钮们) {
      钮.setAttribute('aria-pressed', 钮.dataset.字 === 值 ? 'true' : 'false');
    }
    return 值;
  }

  function 取弹窗字号() {
    const 中 = 网页弹窗字号钮们.find((钮) => 钮.getAttribute('aria-pressed') === 'true');
    return 中 ? 中.dataset.字 : '中';
  }

  // 地图工具内统一的重命名 / 二次确认弹窗。
  // 输入模式 resolve 输入的文字；确认模式 resolve true；取消、Esc、点背景 resolve null。
  // 带字号时输入模式 resolve { 文, 号 }。
  function 询问弹窗(选项 = {}) {
    return new Promise((ok) => {
      if (!网页弹窗) { ok(null); return; }
      if (弹窗请求) {
        const 旧 = 弹窗请求;
        弹窗请求 = null;
        旧.ok(null);
      }
      const 原焦点 = document.activeElement;
      const 本次 = { ok, 输入: !!选项.输入, 字号: !!选项.字号, 原焦点 };
      弹窗请求 = 本次;
      网页弹窗题.textContent = 选项.题 || '';
      网页弹窗题.hidden = !选项.题;
      网页弹窗文.textContent = 选项.文 || '';
      网页弹窗文.hidden = !选项.文;
      网页弹窗输入行.hidden = !选项.输入;
      if (网页弹窗输入名) 网页弹窗输入名.textContent = 选项.输入名 || '名称';
      网页弹窗输入.value = 选项.输入 ? String(选项.值 || '') : '';
      网页弹窗字号行.hidden = !选项.字号;
      if (选项.字号) 设弹窗字号(选项.号 || '中');
      网页弹窗取消.textContent = 选项.取消 || '取消';
      网页弹窗取消.hidden = !!选项.隐藏取消;
      网页弹窗确定.textContent = 选项.确定 || '确定';
      网页弹窗确定.classList.toggle('主', !选项.危险);
      网页弹窗确定.classList.toggle('危险', !!选项.危险);
      网页弹窗.hidden = false;
      requestAnimationFrame(() => {
        if (弹窗请求 !== 本次) return;
        if (选项.输入) {
          网页弹窗输入.focus();
          网页弹窗输入.select();
        } else if (选项.危险) {
          // 破坏性操作默认落在「取消」上，避免顺手回车误删。
          网页弹窗取消.focus();
        } else {
          网页弹窗确定.focus();
        }
      });
    });
  }

  function 关网页弹窗(结果 = null) {
    if (!网页弹窗 || 网页弹窗.hidden) return;
    const 请 = 弹窗请求;
    弹窗请求 = null;
    网页弹窗.hidden = true;
    if (!请) return;
    请.ok(结果);
    const 焦 = 请.原焦点;
    const 可见 = 焦 && 焦.getClientRects && 焦.getClientRects().length > 0;
    if (可见 && 焦 !== document.body && 焦.focus && document.contains(焦)) {
      try { 焦.focus(); } catch (e) {}
    }
  }

  if (网页弹窗框) {
    网页弹窗框.addEventListener('submit', (e) => {
      e.preventDefault();
      if (!弹窗请求) return;
      if (弹窗请求.输入) {
        const v = 网页弹窗输入.value.trim();
        if (!v) { 网页弹窗输入.focus(); return; }
        关网页弹窗(弹窗请求.字号 ? { 文: v, 号: 取弹窗字号() } : v);
      } else {
        关网页弹窗(true);
      }
    });
  }
  for (const 钮 of 网页弹窗字号钮们) {
    钮.addEventListener('click', () => {
      if (!弹窗请求 || !弹窗请求.字号) return;
      设弹窗字号(钮.dataset.字);
      // 点完字号把焦点还给输入框，随手回车就能创建。
      if (!网页弹窗输入行.hidden) 网页弹窗输入.focus();
    });
  }
  if (网页弹窗取消) 网页弹窗取消.addEventListener('click', () => 关网页弹窗(null));
  if (网页弹窗) {
    网页弹窗.addEventListener('click', (e) => {
      if (e.target === 网页弹窗) 关网页弹窗(null);
    });
  }

  let 恢复中 = false;
  let 自动修复中 = false;   // 页面加载时批量修复闭环，期间不逐条记撤销/写库

  // 颜色按明度系数调亮（k>1）或调暗（k<1）；'#rrggbb' 与 'rgba(r,g,b,a)' 都吃
  function 调明度(色, k) {
    if (!isFinite(k) || Math.abs(k - 1) < 1e-6) return 色;
    let r, g, b, a = 1;
    if (色[0] === '#') {
      r = parseInt(色.slice(1, 3), 16); g = parseInt(色.slice(3, 5), 16); b = parseInt(色.slice(5, 7), 16);
    } else {
      const 数 = 色.replace(/[^0-9.,\s]/g, '').split(',');
      r = +数[0]; g = +数[1]; b = +数[2];
      if (数.length > 3) a = +数[3];
    }
    const 算 = (v) => {
      if (k >= 1) return Math.round(v + (255 - v) * Math.min(1, (k - 1) / 0.6));
      return Math.round(v * Math.max(0, k));
    };
    return `rgba(${算(r)}, ${算(g)}, ${算(b)}, ${a})`;
  }

  function 层类型(层) {
    if (!层.模型) return '空';
    if (是图模型(层.模型)) return '图';
    if (层.模型.环.length) return '面';
    if (层.模型.开线.length) return '线';
    return (层.模型.注记.length || (层.模型.地名 || []).length) ? '点' : '空';
  }

  // 当前被选中来调属性的那一层：普通图层或底图
  function 当前目标() {
    if (选中组) return 有效组(选中组);
    if (选中底图) return 底图层;
    return 选中层;
  }

  function 有效组(组id) {
    return 组id && 图层组们.find((g) => g.id === 组id) || null;
  }

  // 组的可见性不单独存状态，直接由成员的可见值汇总：这样旧工作包不需要迁移，
  // 单层眼睛和组眼睛也不会出现两套互相打架的真相。
  function 组成员(组id) {
    return 图层表.filter((l) => l.组 === 组id);
  }

  function 组可见态(组id) {
    const 成员 = 组成员(组id);
    let 可见数 = 0;
    for (const l of 成员) if (l.可见) 可见数++;
    return { 总数: 成员.length, 可见数, 有可见: 可见数 > 0, 全可见: 成员.length > 0 && 可见数 === 成员.length };
  }

  // 不传 值 时按当前状态整体反转：有任何成员可见 -> 全隐藏；全隐藏 -> 全显示。
  function 设组可见(组id, 值) {
    const 成员 = 组成员(组id);
    if (!成员.length) return false;
    const 态 = 组可见态(组id);
    const 新 = 值 === undefined ? !态.有可见 : !!值;
    let 改 = false;
    for (const l of 成员) {
      if (!!l.可见 !== 新) { l.可见 = 新; 改 = true; }
    }
    if (!改) return false;
    画(); 刷图层列表(); 记历史();
    return true;
  }

  // 组滑块是“统一覆盖”：值直接写进每个成员，绘制只读成员自己的值。
  function 设组统一值(组, 键, 值) {
    if (!组) return;
    const 规范 = 键 === '透明' ? Math.max(0, Math.min(1, Number(值))) : Number(值);
    if (!isFinite(规范)) return;
    组[键] = 规范;
    组.统一 = true;
    for (const l of 图层表) if (l.组 === 组.id) l[键] = 规范;
  }

  // 旧版组值只是倍率，成员层没有写死；载入旧快照/工作包时一次性转成成员覆盖值。
  function 迁移组统一值(组们, 层们) {
    for (const g of 组们 || []) {
      if (!g || g.统一) continue;
      const 透 = isFinite(g.透明) ? Math.max(0, Math.min(1, Number(g.透明))) : 1;
      const 明 = isFinite(g.明度) ? Number(g.明度) : 1;
      const 有透 = Math.abs(透 - 1) > 1e-6;
      const 有明 = Math.abs(明 - 1) > 1e-6;
      if (!有透 && !有明) continue;
      for (const l of 层们 || []) if (l.组 === g.id) {
        if (有透) l.透明 = 透;
        if (有明) l.明度 = 明;
      }
      g.统一 = true;
    }
  }

  // 选中组时，成员值一致就显示真实统一值；混合时保留组自己的记录。
  function 同步组显示值(组) {
    if (!组) return;
    const 成员 = 图层表.filter((l) => l.组 === 组.id);
    if (!成员.length) return;
    const 取透 = (l) => l.透明 == null ? 1 : l.透明;
    const 取明 = (l) => l.明度 == null ? 1 : l.明度;
    if (成员.every((l) => Math.abs(取透(l) - 取透(成员[0])) < 1e-6)) 组.透明 = 取透(成员[0]);
    if (成员.every((l) => Math.abs(取明(l) - 取明(成员[0])) < 1e-6)) 组.明度 = 取明(成员[0]);
  }

  // 面板顺序就是绘制顺序：未分组在最下，组按 图层组们 的顺序倒序排在上面，
  // 组内仍按原 图层表 的上下顺序。这样组头拖动、加入分组都会真正改变遮挡。
  function 重整图层表() {
    const 有效 = new Set(图层组们.map((g) => g.id));
    const 新 = [];
    const 已 = new Set();
    const 放 = (l) => {
      if (!l || 已.has(l.id)) return;
      已.add(l.id);
      新.push(l);
    };
    for (const l of 图层表) if (!有效.has(l.组)) 放(l);
    for (let i = 图层组们.length - 1; i >= 0; i--) {
      const gid = 图层组们[i].id;
      for (const l of 图层表) if (l.组 === gid) 放(l);
    }
    for (const l of 图层表) 放(l);
    图层表 = 新;
  }

  // 选中组：顶栏摆位清空，不产生图层多选；滑块改为组级倍率。
  function 设当前组(id) {
    const 组 = 有效组(id);
    if (!组) { 选中组 = null; 刷图层列表(); 画(); return; }
    选中底图 = false; 选中底图项 = null;
    选中组 = 组.id;
    选中层 = null; 模型 = null; 参数 = 默认摆位();
    多选 = new Set(); 多选锚 = null;
    // 让底部滑块显示成员当前的真实统一值，而不是组上残留的旧倍率。
    同步组显示值(组);
    设选中态(false, false);
    同步顶栏();
    刷图层列表();
    画();
  }

  function 下一个组号() {
    const 用 = new Set(图层组们.map((g) => g.id));
    let n = 1;
    while (用.has('G' + n)) n++;
    return n;
  }

  function 新建图层组() {
    const n = 下一个组号();
    图层组们.unshift({ id: 'G' + n, 名: '分组 ' + n, 收起: false, 透明: 1, 明度: 1, 统一: false });
    刷图层列表();
    记历史();
    保存();
  }

  // 把一组图层加入分组，并按落点插到目标成员之前/之后；分组自动展开。
  // 目标成员为空时投到组顶。底图不会进入这里。
  function 加入图层组(组id, ids, 目标id, 侧) {
    const 组 = 有效组(组id);
    if (!组) return false;
    const 搬 = [];
    const 见 = new Set();
    for (const id of ids || []) {
      if (!id || 见.has(id)) continue;
      见.add(id);
      const l = 图层表.find((x) => x.id === id);
      if (!l) continue;
      l.组 = 组id;
      if (组.统一) {
        if (isFinite(组.透明)) l.透明 = Math.max(0, Math.min(1, 组.透明));
        if (isFinite(组.明度)) l.明度 = 组.明度;
      }
      搬.push(l);
    }
    if (!搬.length) return false;
    const 目标 = 目标id ? 图层表.find((l) => l.id === 目标id) : null;
    图层表 = 图层表.filter((l) => !搬.includes(l));
    if (目标 && 目标.组 === 组id) {
      let i = 图层表.indexOf(目标);
      if (i >= 0) {
        // 面板是图层表倒序：目标行上方 = 表里目标之后。
        if (侧 === '上') i += 1;
        图层表.splice(i, 0, ...搬);
      } else {
        图层表.push(...搬);
      }
    } else {
      // 投到组名/组中央：放到组的最上面，也就是表尾。
      图层表.push(...搬);
    }
    组.收起 = false;
    重整图层表();
    刷图层列表();
    画();
    记历史();
    return true;
  }

  async function 重命名组(组) {
    if (!组 || !有效组(组.id)) return;
    const v = await 询问弹窗({
      题: '重命名分组',
      输入: true,
      值: 组.名,
      确定: '保存',
    });
    if (!v) return;
    const 名 = v.trim();
    const 现组 = 有效组(组.id);
    if (!名 || !现组) return;
    现组.名 = 名;
    刷图层列表();
    保存();
  }

  function 解散组(组id) {
    const 组 = 有效组(组id);
    if (!组) return false;
    for (const l of 图层表) if (l.组 === 组id) l.组 = null;
    图层组们 = 图层组们.filter((g) => g.id !== 组id);
    if (选中组 === 组id) 选中组 = null;
    重整图层表();
    刷图层列表();
    画();
    记历史();
    return true;
  }

  function 删除组(组id) {
    const 组 = 有效组(组id);
    if (!组) return false;
    const ids = 图层表.filter((l) => l.组 === 组id).map((l) => l.id);
    for (const id of ids) 清层GPU(id);
    const 集 = new Set(ids);
    图层表 = 图层表.filter((l) => !集.has(l.id));
    多选 = new Set([...多选].filter((id) => !集.has(id)));
    多选锚 = 多选.size ? [...多选][多选.size - 1] : null;
    图层组们 = 图层组们.filter((g) => g.id !== 组id);
    if (选中组 === 组id) 选中组 = null;
    重整图层表();
    if (选中层 && 集.has(选中层.id)) {
      const 余 = 图层表[图层表.length - 1];
      设当前层(余 ? 余.id : null);
    } else {
      刷图层列表();
      画();
    }
    清命中缓存();
    清理失效引用();
    刷空态();
    记历史();
    return true;
  }

  function 合并组向下(组id) {
    const i = 图层组们.findIndex((g) => g.id === 组id);
    if (i < 0 || i >= 图层组们.length - 1) return false;
    const 下 = 图层组们[i + 1];
    for (const l of 图层表) if (l.组 === 组id) l.组 = 下.id;
    下.收起 = false;
    图层组们.splice(i, 1);
    if (选中组 === 组id) 选中组 = 下.id;
    重整图层表();
    刷图层列表();
    画();
    记历史();
    return true;
  }

  function 开组右键(x, y) {
    if (!组右键) return;
    const 组 = 有效组(组菜单组);
    if (!组) return;
    const i = 图层组们.findIndex((g) => g.id === 组.id);
    const 合并 = 组右键.querySelector('[data-组做="向下合并"]');
    if (合并) 合并.disabled = i < 0 || i >= 图层组们.length - 1;
    组右键.hidden = false;
    const 框 = 图层面板.getBoundingClientRect();
    const 菜高 = 组右键.offsetHeight || 110;
    组右键.style.left = Math.max(4, Math.min(x - 框.left, 框.width - 120)) + 'px';
    组右键.style.top = Math.max(4, Math.min(y - 框.top, 框.height - 菜高 - 8)) + 'px';
  }

  function 关组右键() {
    if (组右键) 组右键.hidden = true;
  }

  async function 显示组确认(组) {
    if (!组 || !有效组(组.id)) return;
    const 数 = 图层表.filter((l) => l.组 === 组.id).length;
    const 行 = await 询问弹窗({
      题: '全部删除',
      文: '确定删除「' + 组.名 + '」和其中的 ' + 数 + ' 个图层吗？\n删除后可以用 Ctrl+Z 撤销。',
      确定: '删除',
      危险: true,
    });
    if (行 && 有效组(组.id)) 删除组(组.id);
  }

  // Shift 范围必须按「面板里实际看到的行顺序」算，不能按图层表栈顺序：
  // 分组会被提到面板顶部，组内成员在图层表里却仍按原栈序排列；用栈序会把
  // 视觉上不连续、甚至已经在上一个分组里的图层夹进范围。
  function 显示层序(含底图 = false) {
    if (!层列表) return [];
    return [...层列表.querySelectorAll('.层行')]
      .map((r) => r.dataset.层)
      .filter((id) => id && (含底图 || 图层表.some((l) => l.id === id)));
  }

  function 刷图层列表内部() {
    const 基ids = (window.底图 && window.底图.项列表) ? window.底图.项列表().map((x) => x.id) : [];
    const 全id = new Set([...图层表.map((l) => l.id), ...基ids]);
    for (const id of [...多选]) if (!全id.has(id)) 多选.delete(id);
    if (!多选.size && 选中层) { 多选.add(选中层.id); 多选锚 = 选中层.id; }
    const 多选序 = [...图层表].reverse().map((l) => l.id).concat(基ids).filter((id) => 多选.has(id));
    if (!层列表) return;
    层列表.innerHTML = '';
    const 搜索开 = 层搜索开;
    const 搜索词 = 搜索开 ? 层搜索词.trim().toLowerCase() : '';
    const 搜索有效 = !!搜索词;
    const 搜索命中 = (名) => !搜索有效 || String(名 || '').toLowerCase().includes(搜索词);

    // 睁眼 / 闭眼（闭眼时眼睑下垂 + 一道斜线，比单纯删掉瞳孔更容易读）
    function 眼图标(可见) {
      if (可见) {
        return '<svg viewBox="0 0 24 24" aria-hidden="true">'
          + '<path d="M2.5 12s3.6-6 9.5-6 9.5 6 9.5 6-3.6 6-9.5 6-9.5-6-9.5-6Z" />'
          + '<circle cx="12" cy="12" r="2.6" />'
          + '</svg>';
      }
      return '<svg viewBox="0 0 24 24" aria-hidden="true">'
        + '<path d="M2.5 12s3.6-6 9.5-6 9.5 6 9.5 6-3.6 6-9.5 6-9.5-6-9.5-6Z" />'
        + '<path d="M4 20 20 4" />'
        + '</svg>';
    }

    const 造行 = (层, 是底图, 组id = null) => {
      const 行 = document.createElement('div');
      const 选中此 = 是底图 ? (选中底图项 === 层.id || 多选.has(层.id)) : (多选.has(层.id) || !!(选中层 && 选中层.id === 层.id));
      行.className = '层行' + (选中此 ? ' 选中' : '') + (组id ? ' 组内' : '');
      行.setAttribute('role', 'option');
      行.setAttribute('aria-selected', 选中此 ? 'true' : 'false');
      行.dataset.层 = 层.id;
      if (组id) 行.dataset.组 = 组id;
      if (多选.has(层.id)) 行.classList.add('多选');
      let 拖动过 = false;   // 拖动结束后浏览器仍会补发 click，不能让它把多选收成单行

      const 眼 = document.createElement("button");
      眼.type = "button";
      眼.className = "眼" + (层.可见 ? " 睁" : " 闭");
      眼.setAttribute("data-提示", 层.可见 ? "隐藏" : "显示");
      眼.setAttribute("aria-label", 层.可见 ? "隐藏" : "显示");
      眼.setAttribute("aria-pressed", 层.可见 ? "true" : "false");
      眼.innerHTML = 眼图标(层.可见);
      眼.addEventListener("click", (e) => {
        e.stopPropagation();
        const 新可见 = !层.可见;
        if (是底图) {
          const 批量 = 多选.size > 1 && 多选.has(层.id);
          const ids = 批量 && window.底图 && window.底图.项列表 ? window.底图.项列表().filter((x) => 多选.has(x.id)).map((x) => x.id) : [层.id];
          if (window.底图) for (const id of ids) window.底图.设可见(新可见, id);
          // 底图层 是行显示的依据；撤销后 选中底图项 可能已清空，不同步会让眼睛按钮永远算出同一个方向
          底图层.id = 层.id;
          底图层.可见 = 新可见;
          if (底图层.透明 <= 0.001) 底图层.透明 = 0.7;   // 兼容旧版本隐藏时写坏的 0
          应用底图属性();
          存底图栈(); 画(); 刷图层列表(); 记历史();
          return;
        }
        if (多选.size > 1 && 多选.has(层.id)) {
          for (const l of 图层表) if (多选.has(l.id)) l.可见 = 新可见;
        } else 层.可见 = 新可见;
        画(); 刷图层列表(); 记历史();
      });
      const 名 = document.createElement("span");
      名.className = "层名";
      名.textContent = 层.名 + ((多选.size > 1 && 多选.has(层.id)) ? ' (' + (多选序.indexOf(层.id) + 1) + ')' : '');
      名.setAttribute("data-提示", 是底图 ? "底图" : "双击改名");
      // 搜索结果没有“底图”分组标题，给底图行补一个类型标签。
      if (是底图 && 搜索有效) {
        const 类 = document.createElement('span');
        类.className = '层类';
        类.textContent = '底图';
        行.append(名, 类, 眼);
      } else {
        行.append(名, 眼);
      }
      行.addEventListener('click', (e) => {
        if (拖动过) { 拖动过 = false; return; }
        if (是底图) {
          if (!e.ctrlKey && !e.shiftKey && 选中底图 && 选中底图项 === 层.id && 多选.size <= 1) return;
          const 基们 = (window.底图 && window.底图.项列表) ? window.底图.项列表().map((x) => x.id) : [];
          if (!e.ctrlKey && !e.shiftKey && 选中层 && 选中层.id === 层.id && 多选.size <= 1) return;
          if (e.ctrlKey || e.metaKey) {
            if (多选.has(层.id)) 多选.delete(层.id); else 多选.add(层.id);
          } else if (e.shiftKey && 多选锚 && 基们.indexOf(多选锚) >= 0) {
            const 序 = 显示层序(true).filter((id) => 基们.includes(id));
            const a = 序.indexOf(多选锚), b = 序.indexOf(层.id);
            if (a >= 0 && b >= 0) 多选 = new Set(序.slice(Math.min(a, b), Math.max(a, b) + 1));
            else 多选 = new Set([层.id]);
          } else {
            多选 = new Set([层.id]);
          }
          // Ctrl 取消当前底图后，把当前项交给剩余的最后一张底图；
          // 只剩普通图层时清掉选中底图，但保留多选，交给键盘删除。
          const 余底 = 基们.filter((id) => 多选.has(id));
          if (!余底.length) {
            多选锚 = [...多选].pop() || null;
            选中底图 = false; 选中底图项 = null;
            设当前层(null, true);
            return;
          }
          多选锚 = 多选.has(层.id) ? 层.id : 余底[余底.length - 1];
          选中底图 = true;
          选中底图项 = 余底.includes(层.id) ? 层.id : 余底[余底.length - 1];
          自动选底图 = true;
          if (window.底图 && window.底图.选取) window.底图.选取(选中底图项);
          const it = (window.底图 && window.底图.项列表) ? window.底图.项列表().find((x) => x.id === 选中底图项) : null;
          if (it) { 底图层.id = it.id; 底图层.可见 = it.可见; 底图层.透明 = it.透明度; 底图层.明度 = it.明度; }
          设当前层(null, true);
          return;
        }
        if (e.ctrlKey || e.metaKey) {
          切多选(层.id);
          return;
        }

        // 已是唯一选中：不再重建列表，否则双击的第二下把行换掉、dblclick 会丢
        if (!选中底图 && 选中层 && 选中层.id === 层.id && 多选.size <= 1) return;
        if (e.shiftKey && 多选锚) {
          const 序 = 显示层序(false);
          const a = 序.indexOf(多选锚), b = 序.indexOf(层.id);
          if (a >= 0 && b >= 0) {
            多选 = new Set(序.slice(Math.min(a, b), Math.max(a, b) + 1));
            选中底图 = false; 设当前层(层.id, true);
            return;
          }
        }
        多选 = new Set([层.id]); 多选锚 = 层.id;
        选中底图 = false; 设当前层(层.id);
      });
      // 上下拖动排序 + 拖到图组标题上加入分组。多选时整组一起投放。
      // 搜索结果是只读排序视图：仍可点击/改名/调可见，但不挂拖动排序。
      if (!是底图 && !搜索开) {
        行.addEventListener('pointerdown', (e) => {
          if (e.button !== 0 || e.target.closest('.眼')) return;
          const 起X = e.clientX, 起Y = e.clientY;
          let 动 = false;
          let 落点 = 0;
          let 投放组 = null;
          let 投放标 = null;
          拖动过 = false;
          const 拖动层ids = () => {
            const 选中们 = [...多选].filter((id) => 图层表.some((l) => l.id === id));
            return (多选.size > 1 && 多选.has(层.id) && 选中们.length) ? 选中们 : [层.id];
          };
          // 只收普通图层行：底图也有 .层行（各自有独立排序），但它们的 id 不在
          // 图层表里；混进可见序会让替换槽位对不上，把普通图层挤掉。
          const 行们 = () => [...层列表.querySelectorAll('.层行')].filter((r) => r !== 行
            && r.dataset.层 !== 'BG' && 图层表.some((l) => l.id === r.dataset.层));
          const 算落点 = (y) => {
            let k = 0;
            for (const r of 行们()) {
              const b = r.getBoundingClientRect();
              if (y > b.top + b.height / 2) k++;
            }
            return k;
          };
          const 找组标 = (x, y) => {
            const el = document.elementFromPoint(x, y);
            if (!el || !el.closest) return null;
            const 头 = el.closest('.层组行');
            if (头 && 有效组(头.dataset.组)) return { 组: 头.dataset.组, 头, 行: null, 侧: '' };
            const r = el.closest('.层行[data-组]');
            if (!r || r === 行 || !有效组(r.dataset.组)) return null;
            if (!图层表.some((l) => l.id === r.dataset.层)) return null;
            const b = r.getBoundingClientRect();
            return { 组: r.dataset.组, 头: null, 行: r, 侧: y < b.top + b.height / 2 ? '上' : '下' };
          };
          const 移 = (ev) => {
            if (!动 && Math.hypot(ev.clientX - 起X, ev.clientY - 起Y) < 5) return;
            动 = true;
            拖动过 = true;
            行.classList.add('拖动中');
            const 标 = 找组标(ev.clientX, ev.clientY);
            for (const r of 层列表.querySelectorAll('.层组行, .层行')) r.classList.remove('投放', '插入上', '插入下');
            if (标) {
              投放组 = 标.组;
              投放标 = 标;
              (标.头 || 标.行).classList.add('投放');
              if (标.行) 标.行.classList.add(标.侧 === '上' ? '插入上' : '插入下');
              return;
            }
            投放组 = null;
            投放标 = null;
            落点 = 算落点(ev.clientY);
            const 们 = 行们();
            if (落点 < 们.length) 们[落点].classList.add('插入上');
            else if (们.length) 们[们.length - 1].classList.add('插入下');
          };
          const 放 = () => {
            行.removeEventListener('pointermove', 移);
            行.removeEventListener('pointerup', 放);
            行.removeEventListener('pointercancel', 放);
            if (!动) return;
            行.classList.remove('拖动中');
            for (const r of 层列表.querySelectorAll('.层组行, .层行')) r.classList.remove('投放', '插入上', '插入下');
            if (投放组) {
              const 目标 = 投放标 && 投放标.行 ? 投放标.行.dataset.层 : null;
              const 侧 = 投放标 ? 投放标.侧 : '';
              const ids = 拖动层ids().filter((id) => id !== 目标);
              if (ids.length) 加入图层组(投放组, ids, 目标, 侧);
            } else {
              const 可见序 = 行们().map((r) => r.dataset.层);
              可见序.splice(Math.max(0, Math.min(可见序.length, 落点)), 0, 层.id);
              // 收起的分组没有 DOM 行；不能拿“可见行”直接重建整张图层表，
              // 否则这些行会被过滤掉，等于把组内图层全部删除。
              // 把新的可见顺序填回原来的可见槽位，隐藏层原样留在表里。
              const 可见集 = new Set(可见序);
              const 反序 = 可见序.slice().reverse();
              const 旧表 = 图层表;
              const 新表 = [];
              let k = 0;
              for (const 旧层 of 旧表) {
                if (!可见集.has(旧层.id)) { 新表.push(旧层); continue; }
                const 换 = 旧表.find((x) => x.id === 反序[k]);
                k++;
                if (换) 新表.push(换);
              }
              图层表 = 新表;
              选中底图 = false;
              设当前层(层.id);
              刷图层列表();
              记历史();
            }
            setTimeout(() => { 拖动过 = false; }, 0);
          };
          try { 行.setPointerCapture(e.pointerId); } catch (错) { /* 合成事件/已释放指针 */ }
          行.addEventListener('pointermove', 移);
          行.addEventListener('pointerup', 放);
          行.addEventListener('pointercancel', 放);
        });
      }

      // 底图行的拖动排序：只在底图组内重排
      if (是底图 && !搜索开) {
        行.addEventListener('pointerdown', (e) => {
          if (e.button !== 0 || e.target.closest('.眼')) return;
          const 起Y = e.clientY;
          let 动 = false, 落点 = 0;
          const 基们 = () => [...层列表.querySelectorAll('.层行')].filter((r) => window.底图 && window.底图.项列表().some((x) => x.id === r.dataset.层));
          const 算落点 = (y) => {
            let k = 0;
            for (const r of 基们()) {
              if (r === 行) continue;
              const b = r.getBoundingClientRect();
              if (y > b.top + b.height / 2) k++;
            }
            return k;
          };
          const 移 = (ev) => {
            if (!动 && Math.abs(ev.clientY - 起Y) < 5) return;
            动 = true; 行.classList.add('拖动中');
            落点 = 算落点(ev.clientY);
            for (const r of 层列表.querySelectorAll('.层行')) r.classList.remove('插入上', '插入下');
            const 全 = 基们().filter((r) => r !== 行);
            const 到 = 全[Math.min(落点, 全.length - 1)];
            if (到) 到.classList.add(落点 > 全.indexOf(到) ? '插入下' : '插入上');
          };
          const 放 = () => {
            行.removeEventListener('pointermove', 移);
            行.removeEventListener('pointerup', 放);
            行.removeEventListener('pointercancel', 放);
            if (!动) return;
            行.classList.remove('拖动中');
            for (const r of 层列表.querySelectorAll('.层行')) r.classList.remove('插入上', '插入下');
            const 显示 = 基们().filter((r) => r !== 行).map((r) => r.dataset.层);
            显示.splice(Math.max(0, Math.min(落点, 显示.length)), 0, 行.dataset.层);
            const 栈序 = 显示.slice().reverse();
            if (window.底图 && window.底图.排序) window.底图.排序(栈序);
            存底图栈(); 刷图层列表(); 画();
          };
          try { 行.setPointerCapture(e.pointerId); } catch (错) { /* 合成事件 */ }
          行.addEventListener('pointermove', 移);
          行.addEventListener('pointerup', 放);
          行.addEventListener('pointercancel', 放);
        });
      }

      行.addEventListener('contextmenu', (e) => {
        e.preventDefault();
        e.stopPropagation();
        if (是底图) {
          // 右键已选中的底图行时保留多选；右键未选中的行才收成单张
          if (!(多选.has(层.id) && 多选.size > 1)) 多选 = new Set([层.id]);
          多选锚 = 层.id;
          选中底图 = true; 选中底图项 = 层.id; 自动选底图 = true;
          if (window.底图 && window.底图.选取) window.底图.选取(层.id);
          设当前层(null, true);
          开层右键(e.clientX, e.clientY);
          return;
        }
        选中底图 = false;
        // 右键已选中的行时保留多选，否则菜单会把多选收成单选、只剩「向下合并」。
        const 保多选 = 多选.has(层.id) && 多选.size > 1;
        设当前层(层.id, 保多选);
        开层右键(e.clientX, e.clientY);
      });
      层列表.append(行);
    };

    // 分组显示在最上面；组顺序就是遮挡顺序，组内成员仍按图层表上下排。
    const 组有效 = new Set(图层组们.map((g) => g.id));
    for (const 组 of 图层组们) {
      const 成员 = 图层表.filter((l) => l.组 === 组.id);
      const 命中成员 = 搜索有效 ? 成员.filter((l) => 搜索命中(l.名)) : 成员;
      const 组命中 = 搜索有效 && 搜索命中(组.名);
      // 搜索时只保留组名命中的组，或至少有一个成员命中的组作为上下文。
      if (搜索有效 && !组命中 && !命中成员.length) continue;
      const 头 = document.createElement('div');
      头.className = '层组行' + (组.收起 ? ' 收起' : '') + (选中组 === 组.id ? ' 选中' : '');
      头.dataset.组 = 组.id;
      头.setAttribute('role', 'option');
      头.setAttribute('aria-selected', 选中组 === 组.id ? 'true' : 'false');
      头.setAttribute('aria-expanded', 组.收起 ? 'false' : 'true');
      头.setAttribute('data-提示', '选中分组；点箭头折叠');
      const 折 = document.createElement('span');
      折.className = '组折';
      折.textContent = 组.收起 ? '▸' : '▾';
      折.setAttribute('data-提示', 组.收起 ? '展开分组' : '收起分组');
      折.addEventListener('click', (e) => {
        e.stopPropagation();
        组.收起 = !组.收起;
        刷图层列表();
        保存();
      });
      const 名 = document.createElement('span');
      名.className = '组名';
      名.textContent = 组.名;
      const 数 = document.createElement('span');
      数.className = '组数';
      数.textContent = String(成员.length);
      // 组眼睛汇总成员：只要还有成员可见就显示睁眼，点击一次全部隐藏；
      // 全隐藏时显示闭眼，点击一次全部恢复。组本身不额外存可见状态。
      const 组态 = 组可见态(组.id);
      const 组眼 = document.createElement('button');
      组眼.type = 'button';
      组眼.className = '眼' + (组态.有可见 ? ' 睁' : ' 闭');
      组眼.disabled = !组态.总数;
      组眼.setAttribute('data-提示', !组态.总数 ? '分组为空' : (组态.有可见 ? '隐藏分组' : '显示分组'));
      组眼.setAttribute('aria-label', !组态.总数 ? '分组为空' : (组态.有可见 ? '隐藏分组' : '显示分组'));
      组眼.setAttribute('aria-pressed', 组态.有可见 ? 'true' : 'false');
      组眼.innerHTML = 眼图标(组态.有可见);
      组眼.addEventListener('click', (e) => {
        e.stopPropagation();
        设组可见(组.id);
      });
      组眼.addEventListener('dblclick', (e) => e.stopPropagation());
      头.append(折, 名, 数, 组眼);
       let 拖动过 = false;
      头.addEventListener('click', (e) => {
        e.stopPropagation();
        if (e.target.closest('.组折')) return;
        if (拖动过) { 拖动过 = false; return; }
        设当前组(组.id);
      });
      头.addEventListener('dblclick', (e) => {
        e.stopPropagation();
        if (e.target.closest('.组折') || e.target.closest('.眼')) return;
        重命名组(组);
      });
      头.addEventListener('contextmenu', (e) => {
        e.preventDefault();
        e.stopPropagation();
        设当前组(组.id);
        组菜单组 = 组.id;
        关层右键();
        开组右键(e.clientX, e.clientY);
      });
      // 组头上下拖动 = 改变整组的遮挡顺序；不改组内成员。
      头.addEventListener('pointerdown', (e) => {
        if (搜索开 || e.button !== 0 || e.target.closest('.组折') || e.target.closest('.眼')) return;
        const 起Y = e.clientY;
        let 动 = false, 末Y = 起Y;
        const 组头们 = () => [...层列表.querySelectorAll('.层组行')];
        const 算落点 = (y) => {
          let k = 0;
          for (const h of 组头们()) {
            if (h === 头) continue;
            const b = h.getBoundingClientRect();
            if (y > b.top + b.height / 2) k++;
          }
          return k;
        };
        const 移 = (ev) => {
          if (!动 && Math.abs(ev.clientY - 起Y) < 5) return;
          动 = true; 拖动过 = true; 末Y = ev.clientY;
          // 拖动中不能刷列表：那会把这个组头（指针捕获者）从 DOM 里换掉，
          // 后续 pointermove/pointerup 就再也到不了它。选中留到松手后做。
          头.classList.add('拖动中');
          for (const h of 组头们()) h.classList.remove('插入上', '插入下');
          const 落 = 算落点(ev.clientY);
          const 余 = 组头们().filter((h) => h !== 头);
          const 到 = 余[Math.min(落, 余.length - 1)];
          if (到) 到.classList.add(落 > 余.indexOf(到) ? '插入下' : '插入上');
        };
        const 放 = () => {
          头.removeEventListener('pointermove', 移);
          头.removeEventListener('pointerup', 放);
          头.removeEventListener('pointercancel', 放);
          if (!动) return;
          头.classList.remove('拖动中');
          for (const h of 组头们()) h.classList.remove('插入上', '插入下');
          const 落 = 算落点(末Y);
          const i = 图层组们.findIndex((g) => g.id === 组.id);
          if (i < 0) return;
          图层组们.splice(i, 1);
          图层组们.splice(Math.max(0, Math.min(图层组们.length, 落)), 0, 组);
          重整图层表();
          设当前组(组.id);
          画(); 记历史(); 保存();
          setTimeout(() => { 拖动过 = false; }, 0);
        };
        try { 头.setPointerCapture(e.pointerId); } catch (错) { /* 合成事件 */ }
        头.addEventListener('pointermove', 移);
        头.addEventListener('pointerup', 放);
        头.addEventListener('pointercancel', 放);
      });
      层列表.append(头);
      const 显示成员 = 搜索有效 ? 命中成员 : 成员;
      if (!组.收起 && 显示成员.length) {
        for (let k = 显示成员.length - 1; k >= 0; k--) 造行(显示成员[k], false, 组.id);
      }
    }

    // 上面画的在上：先倒序列普通图层（已归组的已在上面的分组里显示）
    for (let k = 图层表.length - 1; k >= 0; k--) {
      const l = 图层表[k];
      if (l.组 && 组有效.has(l.组)) continue;
      if (搜索有效 && !搜索命中(l.名)) continue;
      造行(l, false);
    }

    // 底图永远在最底下，不参与普通图层分组
    if (window.底图 && window.底图.项列表) {
      const 项们 = window.底图.项列表();
      const 命中项们 = 搜索有效 ? 项们.filter((it) => 搜索命中(it.名)) : 项们;
      if (命中项们.length) { const 组 = document.createElement('div'); 组.className = '层组'; 组.textContent = '底图'; 层列表.append(组); }
      for (let k = 命中项们.length - 1; k >= 0; k--) { const it = 命中项们[k]; 造行({ id: it.id, 名: it.名, 可见: it.可见, 透明: it.透明度, 明度: it.明度 }, true); }
      if (自动选底图 && !选中底图项 && 项们.length) 选中底图项 = 项们[项们.length - 1].id;
    } else if (window.底图 && window.底图.有图()) {
      if (!搜索有效 || 搜索命中(底图层.名)) 造行(底图层, true);
    }

    if (搜索有效 && !层列表.querySelector('.层行, .层组行')) {
      const 空 = document.createElement('div');
      空.className = '层空';
      空.textContent = '没有匹配的图层、底图或分组。';
      层列表.append(空);
    } else if (!图层表.length && !(window.底图 && window.底图.有图())) {
      const 空 = document.createElement('div');
      空.className = '层空';
      空.textContent = '还没有普通图层。用右下角「+」导入 geojson 或底图。';
      层列表.append(空);
    }

    // 同步底部两个滑块：只对普通图层、分组和底图生效。
    const 目标 = 当前目标();
    const 透明百 = 目标 ? Math.round(目标.透明 * 100) : 100;
    const 明度百 = 目标 ? Math.round(目标.明度 * 100) : 100;
    if (透视滑) { 透视滑.value = String(透明百); 透视滑.disabled = !目标; }
    if (透视值) 透视值.textContent = 透明百 + '%';
    if (明度滑) { 明度滑.value = String(明度百); 明度滑.disabled = !目标; }
    if (明度值) 明度值.textContent = 明度百 + '%';

    if (洋葱皮钮) 洋葱皮钮.setAttribute('aria-pressed', 洋葱皮 ? 'true' : 'false');
  }

  // 把底图层上的显示属性推给 WebGL 那层
  function 存底图栈() {
    if (!window.底图 || !window.底图.项列表) return;
    库写('底图栈', window.底图.项列表().map((it) => ({ id: it.id, 名: it.名, 透明: it.透明度, 明度: it.明度, 可见: it.可见 })));
  }

  function 应用底图属性() {
    if (!window.底图) return;
    const id = (底图层.id && 底图层.id !== 'BG') ? 底图层.id : 选中底图项;
    // 还没有底图项时直接返回：以前这里会走 底图.目标() 凭空造一个「底图」项，
    // 再把只含这一项的栈写回 IndexedDB，重载时整栈底图被冲掉。
    if (!id) return;
    if (window.底图.项列表 && !window.底图.项列表().some((x) => x.id === id)) return;
    window.底图.设可见(底图层.可见, id);
    // 隐藏只靠 可见 标志：透明度写成 0 会被存进底图栈，撤销/刷新后变成「眼睛睁着却全透明」
    window.底图.设透明度(底图层.透明, id);
    window.底图.设明度(底图层.明度, id);
    存底图栈();
  }

  /* ── 右键菜单 ── */

  function 开层右键(x, y) {
    if (!层右键) return;
    关组右键();
    // 多选只合并选中的层，目标是最下面那个选中层；单选仍向下并入相邻层。
    // 图片层不能和别的层烘焙进同一套模型坐标，所以任何选中/相邻图片都置灰。
    const 合并钮 = 层右键.querySelector('[data-层做="向下合并"]');
    const 归零钮 = 层右键.querySelector('[data-层做="归零"]');
    const 导出钮 = 层右键.querySelector('[data-层做="导出geojson"]');
    const 导出PNG项 = 层右键.querySelector('[data-层做="导出png"]');
    const 删除钮 = 层右键.querySelector('[data-层做="删除"]');
    if (删除钮) 删除钮.textContent = 多选.size > 1 ? '删除选中的 ' + 多选.size + ' 项' : '删除';
    const 位 = 选中层 ? 图层表.indexOf(选中层) : -1;
    const 选中们 = 多选.size > 1 ? 图层表.filter((l) => 多选.has(l.id)) : (选中层 ? [选中层] : []);
    const 多选合 = 选中们.length > 1;
    const 图挡 = 选中们.some((l) => 是图模型(l.模型));
    const 单层挡 = 位 <= 0 || (位 > 0 && 是图模型(图层表[位 - 1].模型));
    if (合并钮) {
      合并钮.textContent = 多选合 ? '合并选中层' : '向下合并';
      合并钮.disabled = 选中底图 || (多选合 ? 图挡 : (图挡 || 单层挡));
    }
    // 单层 geojson 只对单选的非图片矢量层开放；底图、图片、多选都不出这一项。
    if (归零钮) {
      归零钮.hidden = 选中底图 || 多选.size > 1;
      归零钮.disabled = !选中层 || !有矢量对象(选中层) || 是图模型(选中层.模型);
    }
    if (导出钮) 导出钮.hidden = 选中底图 || !有矢量对象(选中层);
    if (导出PNG项) {
      const 可导 = 选中底图 ? [] : 选中们.filter(可导出层);
      导出PNG项.hidden = 选中底图;
      导出PNG项.disabled = !可导.length;
      导出PNG项.textContent = 可导.length > 1
        ? '导出选中的 ' + 可导.length + ' 层 PNG…'
        : '导出此层 PNG…';
    }
    层右键.hidden = false;
    const 框 = 图层面板.getBoundingClientRect();
    const 菜高 = 层右键.offsetHeight || 120;
    层右键.style.left = Math.max(4, Math.min(x - 框.left, 框.width - 120)) + 'px';
    层右键.style.top = Math.max(4, Math.min(y - 框.top, 框.height - 菜高 - 8)) + 'px';
  }

  function 关层右键() {
    if (层右键) 层右键.hidden = true;
  }

  function 开图层面板(开) {
    if (!图层面板) return;
    if (!开 && 层搜索开) 开层搜索(false, false);
    图层面板.hidden = !开;
    if (图层钮) 图层钮.setAttribute('aria-expanded', 开 ? 'true' : 'false');
    if (开) 刷图层列表();
  }

  // 图层搜索：顶部的新建加号临时变成关闭叉，右侧整条工具行变成输入框。
  // 下方的 刷图层列表() 按 层搜索开/层搜索词 过滤普通图层、底图和图层组。
  function 开层搜索(开, 聚焦 = true) {
    const 新开 = !!开;
    层搜索开 = 新开;
    if (!新开) 层搜索词 = '';
    if (层新建组) 层新建组.hidden = 新开;
    if (洋葱皮钮) 洋葱皮钮.hidden = 新开;
    if (层搜索钮) 层搜索钮.hidden = 新开;
    if (层搜索行) 层搜索行.hidden = !新开;
    if (层搜索框) {
      层搜索框.value = 新开 ? 层搜索词 : '';
      if (!新开) {
        try { 层搜索框.blur(); } catch (错) { /* 忽略 */ }
      } else {
        层搜索框.setAttribute('aria-label', '搜索图层、底图或分组');
      }
    }
    if (层新建) {
      层新建.classList.toggle('搜索关闭', 新开);
      层新建.title = 新开 ? '关闭搜索' : '新建图层';
      层新建.setAttribute('aria-label', 新开 ? '关闭搜索' : '新建图层');
      层新建.setAttribute('data-提示', 新开 ? '关闭搜索' : '新建图层');
    }
    刷图层列表();
    if (新开 && 聚焦) {
      requestAnimationFrame(() => {
        if (层搜索开 && 层搜索框 && !层搜索行.hidden) 层搜索框.focus();
      });
    }
  }

  // 左侧绘图栏：和阅读器「节」栏同一套开合——钮切换、左拨开、右拨收；
  // 按钮允许和图层栏同时展开，滚轮规则由下面的 拨面板 负责。
  function 开绘图面板(开) {
    if (!绘图面板) return;
    绘图面板.hidden = !开;
    if (绘图钮) 绘图钮.setAttribute('aria-expanded', 开 ? 'true' : 'false');
  }

  // 一次只有一个工具：选择 / 顶点
  // 离开绘制工具时，未完成的折线只在本次绘制内有效：清掉缓存点，
  // 并把这次半截笔画压进撤销栈的快照一起截掉，避免切回来 Ctrl+Z 又把它捞出来。
  function 丢弃绘制态() {
    if (!绘制态) return;
    绘制态 = null;
    绘制悬停 = null;
    合并.键 = ''; 合并.时 = 0;
    let 基 = -1;
    for (let i = 历史.栈.length - 1; i >= 0; i--) {
      try { if (!JSON.parse(历史.栈[i]).绘制) { 基 = i; break; } } catch (e) {}
    }
    历史.栈 = 基 >= 0 ? 历史.栈.slice(0, 基 + 1) : [];
    历史.字节 = 历史.栈.reduce((n, s) => n + s.length, 0);
    历史.位 = 历史.栈.length - 1;
    压历史(快照());
    保存();
  }

  function 设工具(名) {
    if (地形模式) return;
    const 旧 = 工具;
    if (旧 === '绘制' && 名 !== '绘制') 丢弃绘制态();
    工具 = 名;
    if (名 === '绘制' && 旧 !== '绘制' && 模型 && 清除全模型重合注记()) {
      标几何脏(模型);
      记历史();
    }
    // 面/线工具是上色工具，行为不依赖选区：进入时保留当前选择，只清临时遮罩
    if (名 === '面' && 旧 !== '面') 清面遮罩(false);
    else if (旧 === '面' && 名 !== '面') 清面遮罩(false);
    if (名 === '线' && 旧 !== '线') { 清线遮罩(false); 高亮链 = null; 高亮层 = null; }
    else if (旧 === '线' && 名 !== '线') 清线遮罩(false);
    if (名 !== '擦除') 擦除指针 = null;
    面拖拽 = null;
    线套索 = null;
    选择按下 = null;
    清套索覆盖();
    if (名 !== '线') { 高亮链 = null; 高亮层 = null; }
    // 空白单击只关画布选框；切回几何工具时从仍存在的当前层恢复对象选中。
    if (名 === '选择' || 名 === '顶点' || 名 === '绘制' || 名 === '擦除') {
      设选中态(!!选中层, false);
    }
    for (const 钮 of document.querySelectorAll('.绘具')) 钮.setAttribute('aria-pressed', 钮.dataset.工具 === 名 ? 'true' : 'false');
    重置悬停();
    更新光标();
    if (名 === '选择' && 上次指针) 排悬停(上次指针[0], 上次指针[1], 上次Shift);
    // 不自动改倍率；倍率到 10 倍以上才显示顶点，免得几千个点拖慢渲染
    画();
    刷诊断();
  }

  // 屏幕 → 当前层的模型坐标（反投 → 反贴球面 → 反弯点）
  function 屏幕到模型(px, py) {
    if (!模型) return null;
    const 经纬 = 反投([px, py]);
    if (!经纬) return null;
    const 缩 = 参数.角径 / Math.max(1e-9, 模型.元.高);
    const 平面 = K.反贴球面(经纬, [参数.经度, 参数.纬度], 缩, -参数.旋转);
    return 反弯点(平面, 参数.弯曲, ...弯宽高(模型));
  }

  // 找离指针最近的顶点（12px 以内）
  function 找顶点(px, py, 含绘制) {
    const t找 = performance.now();
    if (!模型) { 性能计.找点 += performance.now() - t找; return null; }
    let 近 = null, 最 = 12;
    const 扫 = (链) => {
      for (let i = 0; i < 链.length; i++) {
        const s = 平面到屏幕(链[i]);
        if (!s) continue;
        const d = Math.hypot(s[0] - px, s[1] - py);
        if (d < 最) { 最 = d; 近 = { 链, 位: i }; }
      }
    };
    const 网可用 = 顶点网格.模型 === 模型 && 顶点网格.键 === 当前顶点键();
    if (网可用) {
      const 格 = 顶点网格.格 || 12;
      const cx = Math.floor(px / 格), cy = Math.floor(py / 格);
      for (let dx = -1; dx <= 1; dx++) {
        for (let dy = -1; dy <= 1; dy++) {
          const 桶 = 顶点网格.桶.get((cx + dx) * 200000 + (cy + dy));
          if (!桶) continue;
          for (const k of 桶) {
            const x = 顶点屏.x[k], y = 顶点屏.y[k];
            const d = Math.hypot(x - px, y - py);
            if (d < 最) {
              最 = d;
              近 = { 链: 顶点网格.链表[顶点屏.链号[k]], 位: 顶点屏.位[k] };
            }
          }
        }
      }
    } else if (Date.now() >= 滚轮活跃到) {
      // 屏幕网格未建立/过期：用与视角无关的模型空间网格兜底；只有模型没有
      // 任何可建网格的点时才退回全量扫描。低倍率第一次会付一次建网格成本。
      const t模 = performance.now();
      const 网 = 取模网(模型);
      性能计.模网建 += performance.now() - t模;
      const 候 = 网 ? 模网找(网, px, py, 12, null) : null;
      if (候) 近 = { 链: 候.链, 位: 候.位 };
      else if (!网) for (const 链 of 模型.环.concat(模型.开线)) 扫(链);
    } else {
      性能计.找点 += performance.now() - t找;
      return null;
    }
    if (含绘制 && 绘制态) 扫(绘制态.链);
    性能计.找点 += performance.now() - t找;
    return 近;
  }

  // 地名文字命中：按当前排布后的碰撞箱判断（被移到别处或隐藏的地名也在同一布局里）。
  // 从最上层往下找，保证与绘制层序一致；只读模型，不改变当前操作层。
  function 找地名(px, py) {
    if (!地名可见()) return null;
    const [宽, 高] = 尺寸();
    const 布局 = 屏幕地名布局(宽, 高);
    if (!布局) return null;
    for (let i = 图层表.length - 1; i >= 0; i--) {
      const 层 = 图层表[i];
      if (!层 || !层.可见 || !层.模型) continue;
      const 地们 = 层.模型.地名 || [];
      if (!地们.length) continue;
      for (let j = 地们.length - 1; j >= 0; j--) {
        const 地 = 地们[j];
        if (!地 || !Array.isArray(地.点)) continue;
        const 项 = 布局.按地.get(地);
        if (!项 || !项.显示 || !项.盒) continue;
        const 盒 = 项.盒;
        if (px >= 盒.x0 && px <= 盒.x1 && py >= 盒.y0 && py <= 盒.y1) {
          return { 层, 地, 位: j, 屏: [项.锚[0], 项.锚[1]] };
        }
      }
    }
    return null;
  }

  // 孤立点（注记）不在环/开线里，找顶点找不到；绘制工具单独给它们 12px 命中。
  function 找注记(px, py) {
    if (!模型) return null;
    let 近 = null, 最 = 12;
    const 看 = (点, 位, 地名 = false) => {
      if (!Array.isArray(点)) return;
      const s = 平面到屏幕(点);
      if (!s) return;
      const d = Math.hypot(s[0] - px, s[1] - py);
      if (d < 最) { 最 = d; 近 = { 注记: true, 地名, 位, 点, 屏: s }; }
    };
    for (let i = 0; i < (模型.注记 || []).length; i++) 看(模型.注记[i], i);
    if (地名可见()) {
      for (let i = 0; i < (模型.地名 || []).length; i++) 看(模型.地名[i] && 模型.地名[i].点, i, true);
    }
    return 近;
  }

  // 绘制工具的顶点命中：真实链顶点优先，其次孤立点。
  function 找绘制点(px, py, 含绘制) {
    return 找顶点(px, py, 含绘制) || 找注记(px, py);
  }

  // 拖顶点时的吸附目标：指针附近（容差像素内）的其它顶点
  function 找吸附(px, py, 拖拽) {
    const t找 = performance.now();
    if (!模型 || !拖拽) { 性能计.找吸 += performance.now() - t找; return null; }
    let 近 = null, 最 = Math.max(0.5, 容差像素);
    const 拖中 = 拖拽.型 === '点';
    const 网可用 = 顶点网格.模型 === 模型
      && (顶点网格.键 === 当前顶点键() || (拖中 && 顶点网格.视键 === 当前顶点视键()));
    if (网可用) {
      const 格 = 顶点网格.格 || 12;
      const cx = Math.floor(px / 格), cy = Math.floor(py / 格);
      for (let dx = -1; dx <= 1; dx++) {
        for (let dy = -1; dy <= 1; dy++) {
          const 桶 = 顶点网格.桶.get((cx + dx) * 200000 + (cy + dy));
          if (!桶) continue;
          for (const k of 桶) {
            const 链 = 顶点网格.链表[顶点屏.链号[k]], 位 = 顶点屏.位[k];
            if (链 === 拖拽.链 && 位 === 拖拽.位) continue;
            const x = 顶点屏.x[k], y = 顶点屏.y[k];
            const d = Math.hypot(x - px, y - py);
            if (d <= 最) {
              最 = d;
              近 = { 点: 链[位], 屏: [x, y], 链, 位 };
            }
          }
        }
      }
    } else {
      // 屏幕网格不可用时用模型网格；拖点期间沿用拖拽前的网格（其它点没动）。
      let 网 = 顶点模网.get(模型);
      const 信息 = 取模型信息(模型);
      if (!网 || (!拖中 && (网.编号 !== 信息.编号 || 网.版本 !== 信息.版本))
        || 网.链表.length !== 模型.环.length + 模型.开线.length) {
        const t模 = performance.now();
        网 = 取模网(模型);
        性能计.模网建 += performance.now() - t模;
      }
      const 候 = 网 ? 模网找(网, px, py, 最, 拖拽) : null;
      if (候) 近 = 候;
      else if (!网) {
        for (const 链 of 模型.环.concat(模型.开线)) {
          for (let i = 0; i < 链.length; i++) {
            if (链 === 拖拽.链 && i === 拖拽.位) continue;
            const s = 平面到屏幕(链[i]);
            if (!s) continue;
            const d = Math.hypot(s[0] - px, s[1] - py);
            if (d <= 最) { 最 = d; 近 = { 点: 链[i], 屏: s, 链, 位: i }; }
          }
        }
      }
    }
    性能计.找吸 += performance.now() - t找;
    return 近;
  }

  // 点到线段的距离
  function 到线段(px, py, a, b) {
    const dx = b[0] - a[0], dy = b[1] - a[1];
    const 长2 = dx * dx + dy * dy;
    let t = 长2 ? ((px - a[0]) * dx + (py - a[1]) * dy) / 长2 : 0;
    t = Math.max(0, Math.min(1, t));
    return Math.hypot(px - (a[0] + dx * t), py - (a[1] + dy * t));
  }

  // 找离指针最近的一条线（8px 以内）
  function 找线(px, py) {
    if (!模型) return null;
    let 近 = null, 最 = 8;
    for (const 链 of 模型.环.concat(模型.开线)) {
      let 前 = null;
      for (const p of 链) {
        const s = 平面到屏幕(p);
        if (!s) { 前 = null; continue; }
        if (前) {
          const d = 到线段(px, py, 前, s);
          if (d < 最) { 最 = d; 近 = { 链 }; }
        }
        前 = s;
      }
    }
    return 近;
  }

  /* ── 面工具：由线围成的闭合区域 ─────────────────── */

  function 环面积(环) {
    let s = 0;
    for (let i = 0, j = 环.length - 1; i < 环.length; j = i++) {
      s += 环[j][0] * 环[i][1] - 环[i][0] * 环[j][1];
    }
    return Math.abs(s / 2);
  }

  function 点在环内(p, 环) {
    let 内 = false;
    for (let i = 0, j = 环.length - 1; i < 环.length; j = i++) {
      const xi = 环[i][0], yi = 环[i][1], xj = 环[j][0], yj = 环[j][1];
      if ((yi > p[1]) !== (yj > p[1]) && p[0] < (xj - xi) * (p[1] - yi) / (yj - yi) + xi) 内 = !内;
    }
    return 内;
  }

  // 屏幕 → 任意图层的模型坐标
  function 到层模型(px, py, 层) {
    if (!层 || !层.模型) return null;
    const 经纬 = 反投([px, py]);
    if (!经纬) return null;
    const 缩 = 层.摆位.角径 / Math.max(1e-9, 层.模型.元.高);
    const 平面 = K.反贴球面(经纬, [层.摆位.经度, 层.摆位.纬度], 缩, -层.摆位.旋转);
    return 反弯点(平面, 层.摆位.弯曲, ...弯宽高(层.模型));
  }

  // GeoJSON 的 Polygon 自带外环/洞分组。分组只决定「这一点是实体还是洞」，
  // 真正的面仍由 找面.js 在真实线段图上找，这样面上再画十字线也能切成小面。
  function 面组材质(模型, m) {
    let 材 = null, 材面积 = Infinity, 在洞 = false;
    for (const 组 of 模型.面组 || []) {
      const 外 = 模型.环[组.外];
      if (!外 || !点在环内(m, 外)) continue;
      if ((组.洞 || []).some((i) => 模型.环[i] && 点在环内(m, 模型.环[i]))) { 在洞 = true; continue; }
      const a = 环面积(外);
      if (a < 材面积) { 材面积 = a; 材 = 组; }
    }
    return { 材, 在洞 };
  }

  // 问题面组（跨缝/含极）在模型空间可能把一个极点附近点判到环外；
  // 用经纬度 d3.geoContains 按球面外环+洞兜底，结果仍返回模型环供遮罩使用。
  function 经纬在面组(层, 模, 组, 经纬) {
    if (!经纬 || !组) return false;
    const 外 = 模.环[组.外];
    if (!Array.isArray(外) || 外.length < 3) return false;
    const 外信息 = 取环经纬信息(层, 外, true);
    const 外环 = 取环经纬数组(外信息);
    if (!外环) return false;
    const 坐标 = [修经纬绕向(外环, false)];
    for (const i of 组.洞 || []) {
      const 洞 = 模.环[i];
      if (!Array.isArray(洞) || 洞.length < 3) return false;
      const 信息 = 取环经纬信息(层, 洞, true);
      const 环 = 取环经纬数组(信息);
      if (!环) return false;
      坐标.push(修经纬绕向(环, true));
    }
    return d3.geoContains({ type: 'Polygon', coordinates: 坐标 }, 经纬);
  }

  const 层面组球面缓存 = new WeakMap();
  function 层面组有球面(层, 模) {
    if (!模 || !Array.isArray(模.面组) || !模.面组.length) return false;
    const 签 = 经纬环签(层);
    const 旧 = 层面组球面缓存.get(模);
    if (旧 && 旧.签 === 签) return 旧.有;
    let 有 = false;
    for (const g of 模.面组) {
      const 外 = 模.环[g.外];
      const 洞们 = (g.洞 || []).map((i) => 模.环[i]);
      if (组需要球面(层, 外, 洞们)) { 有 = true; break; }
    }
    层面组球面缓存.set(模, { 签, 有 });
    return 有;
  }

  function 面组球面命中(层, 模, 经纬) {
    if (!经纬 || !层面组有球面(层, 模)) return null;
    for (const g of 模.面组) {
      const 外 = 模.环[g.外];
      const 洞们 = (g.洞 || []).map((i) => 模.环[i]);
      if (!组需要球面(层, 外, 洞们)) continue;
      if (经纬在面组(层, 模, g, 经纬)) return g;
    }
    return null;
  }

  // 所有可见层里，把点包住的最小面。GeoJSON 分组只用来排除洞；
  // 手画线没有分组，直接走 找面.js。
  function 找面(px, py) {
    const 经纬 = 反投([px, py]);
    for (let k = 图层表.length - 1; k >= 0; k--) {
      const 层 = 图层表[k];
      if (!层.可见 || 层.面 || !层.模型) continue;
      const m = 到层模型(px, py, 层);
      if (!m) continue;
      let 材质组 = null;
      if (Array.isArray(层.模型.面组) && 层.模型.面组.length) {
        const 组态 = 面组材质(层.模型, m);
        材质组 = 组态.材;
        if (!材质组 && 组态.在洞) {
          const 球组 = 面组球面命中(层, 层.模型, 经纬);
          if (球组) {
            return {
              层,
              环: 层.模型.环[球组.外].map((p) => [p[0], p[1]]),
              洞: (球组.洞 || []).filter((i) => 层.模型.环[i]).map((i) => 层.模型.环[i].map((p) => [p[0], p[1]])),
            };
          }
          continue;   // 洞内且没有岛：这里不是面
        }
      }
      const r = window.找面模块 && window.找面模块.在模型找面(层.模型, m);
      if (r && r.环 && r.环.length >= 3) return { 层, 环: r.环, 洞: r.洞 || [] };
      if (材质组) {
        return {
          层,
          环: 层.模型.环[材质组.外].map((p) => [p[0], p[1]]),
          洞: (材质组.洞 || []).filter((i) => 层.模型.环[i]).map((i) => 层.模型.环[i].map((p) => [p[0], p[1]])),
        };
      }
      const 球组 = 面组球面命中(层, 层.模型, 经纬);
      if (球组) {
        return {
          层,
          环: 层.模型.环[球组.外].map((p) => [p[0], p[1]]),
          洞: (球组.洞 || []).filter((i) => 层.模型.环[i]).map((i) => 层.模型.环[i].map((p) => [p[0], p[1]])),
        };
      }
    }
    return null;
  }

  // 已经生成的面层（点上去要能选中/改色，而不是再建一个）
  function 找面层(px, py) {
    const 经纬 = 反投([px, py]);
    for (let k = 图层表.length - 1; k >= 0; k--) {
      const 层 = 图层表[k];
      if (!层.面 || !层.可见 || !层.模型) continue;
      const m = 到层模型(px, py, 层);
      if (!m) continue;
      if (Array.isArray(层.模型.面组) && 层.模型.面组.length) {
        if (面组命中(层.模型, m)) return 层;
        if (面组球面命中(层, 层.模型, 经纬)) return 层;
        continue;
      }
      for (const 环 of 层.模型.环) {
        if (环.length >= 3 && 点在环内(m, 环)) return 层;
      }
    }
    return null;
  }

  /* ── 面工具：先选临时遮罩，选色确认后才落成新图层 ── */

  let 面遮罩们 = [];          // [{ 层id, 环, 洞 }]：坐标都是源层自己的模型坐标
  let 面遮罩版本 = 0;          // 遮罩集合变化时递增，供面积缓存失效
  let 面上次色 = '#c0392b';

  function 清面遮罩(重画) {
    const 有 = 面遮罩们.length;
    if (有) 面遮罩版本++;
    面遮罩们 = [];
    if (重画) 画();
    if (有) 刷诊断();
  }

  // 面工具的普通单击（松开时执行）：点已选遮罩 = 收成它/取消；
  // 点新面 = 替换或 Ctrl 叠加；点空白 = 无 Ctrl 清空，Ctrl 保留。
  function 面单击选择(px, py, 加选) {
    const 遮 = 遮罩命中(px, py);
    if (遮 >= 0) {
      if (加选) 面遮罩们.splice(遮, 1);
      else {
        const 罩 = 面遮罩们[遮];
        if (罩 && (!选中层 || 选中层.id !== 罩.层id)) 设当前层(罩.层id, false, false);
        if (面遮罩们.length <= 1) 面遮罩们 = [];
        else 面遮罩们 = [面遮罩们[遮]];
      }
      面遮罩版本++;
      画(); 刷诊断();
      return;
    }
    let 命中 = 找面(px, py);
    if (!命中) {
      // 已生成的面层（层.面）不参与 找面()；面工具单击也要能选中它。
      const 层 = 找面层(px, py);
      if (层 && Array.isArray(层.模型.面组) && 层.模型.面组.length) {
        const m = 到层模型(px, py, 层);
        let g = m ? 面组材质(层.模型, m).材 : null;
        if (!g) g = 面组球面命中(层, 层.模型, 反投([px, py]));
        if (g) {
          命中 = {
            层,
            环: 层.模型.环[g.外].map((p) => [p[0], p[1]]),
            洞: (g.洞 || []).filter((i) => 层.模型.环[i]).map((i) => 层.模型.环[i].map((p) => [p[0], p[1]])),
          };
        }
      }
    }
    if (!命中) {
      if (!加选) {
        if (面遮罩们.length) 面遮罩版本++;
        面遮罩们 = [];
        画(); 刷诊断();
      }
      return;
    }
    if (!加选 && (!选中层 || 选中层.id !== 命中.层.id)) {
      设当前层(命中.层.id, false, false);
    }
    const 新 = {
      层id: 命中.层.id,
      环: 命中.环.map((p) => [p[0], p[1]]),
      洞: (命中.洞 || []).map((h) => h.map((p) => [p[0], p[1]])),
    };
    const 屏视 = 当前屏签视();
    新.屏键 = 面罩屏签(新);
    新.屏视 = 屏视;
    if (加选) {
      // 点击加选也要和已有遮罩做屏幕去重，避免同一块面从两层各加一次。
      if (新.屏键) {
        const 同屏 = 面遮罩们.some((x) => {
          if (!x.屏键 || x.屏视 !== 屏视) {
            x.屏键 = 面罩屏签(x);
            x.屏视 = 屏视;
          }
          return x.屏键 === 新.屏键;
        });
        if (同屏) return;
      }
      面遮罩们.push(新);
    } else 面遮罩们 = [新];
    面遮罩版本++;
    画(); 刷诊断();
  }

  function 遮罩命中(px, py) {
    for (let i = 面遮罩们.length - 1; i >= 0; i--) {
      const 罩 = 面遮罩们[i];
      const 层 = 图层表.find((l) => l.id === 罩.层id);
      if (!层 || !层.模型) continue;
      const m = 到层模型(px, py, 层);
      if (m && 点在环内(m, 罩.环) && !(罩.洞 || []).some((h) => 点在环内(m, h))) return i;
    }
    return -1;
  }

  // 遮罩只是屏幕上的临时覆盖，不进 图层表。
  // 这里把遮罩先画到离屏画布：同一块区域重复命中时只保留一层不透明度，
  // 不会因为叠了两条遮罩而变深；视图不变时直接复用缓存，拖动套索不再逐帧重投影。
  let 遮罩层画布 = null, 遮罩层上 = null, 遮罩层签 = '', 遮罩路径 = null, 遮罩待补 = 0;
  let 遮罩线画布 = null, 遮罩线上 = null; // 描边单独缓存：填充半透明、描边不透明，不能共用一张画布

  function 画面遮罩() {
    if (!面遮罩们.length) {
      遮罩层签 = '';
      遮罩路径 = null;
      if (遮罩待补) { clearTimeout(遮罩待补); 遮罩待补 = 0; }
      return;
    }
    const [宽, 高] = 尺寸();
    const 层表 = new Map(图层表.map((l) => [l.id, l]));
    // 遮罩也用当前 CSS 变量，不能落到主题刷新前的红色缓存。
    const 遮罩色 = 取当前遮罩色();
    const 签件 = [
      面遮罩版本, 宽, 高, dpr, 投影项.名, 视图.经度, 视图.纬度, 视图.倍率, 视图.转角 || 0,
      遮罩色,
    ];
    for (const 罩 of 面遮罩们) {
      const 层 = 层表.get(罩.层id);
      const 信息 = 层 && 层.模型 ? 取模型信息(层.模型) : null;
      签件.push(
        罩.层id, 层 ? (层.可见 ? 1 : 0) : 0,
        信息 ? 信息.编号 : 0, 信息 ? 信息.版本 : 0,
        层 ? 层.摆位.经度 : 0, 层 ? 层.摆位.纬度 : 0,
        层 ? 层.摆位.角径 : 0, 层 ? 层.摆位.旋转 : 0, 层 ? 层.摆位.弯曲 : 0,
        层 ? 层.模型.元.宽 : 0, 层 ? 层.模型.元.高 : 0,
        层 ? 层.模型.元.弯宽 : 0, 层 ? 层.模型.元.弯高 : 0,
      );
    }
    const 签 = 签件.join('|');
    if (签 !== 遮罩层签) {
      // 滚轮缩放会每帧改变投影；面遮罩的整环重投影 + 大面积填充在 34x 以上
      // 单帧可达 20–40ms。缩放期间先不重建，停下 220ms 后再补一次。
      if (Date.now() < 滚轮活跃到 && 视图.倍率 >= 8) {
        if (!遮罩待补) {
          遮罩待补 = setTimeout(() => { 遮罩待补 = 0; 画(); }, 220);
        }
        return;
      }
      if (遮罩待补) { clearTimeout(遮罩待补); 遮罩待补 = 0; }
      遮罩层签 = 签;
      const 像宽 = Math.max(1, Math.round(宽 * dpr)), 像高 = Math.max(1, Math.round(高 * dpr));
      if (!遮罩层画布) {
        遮罩层画布 = document.createElement('canvas');
        遮罩层上 = 遮罩层画布.getContext('2d');
        遮罩线画布 = document.createElement('canvas');
        遮罩线上 = 遮罩线画布.getContext('2d');
      }
      if (!遮罩层上 || !遮罩线上) { 遮罩路径 = null; return; }
      for (const 布 of [遮罩层画布, 遮罩线画布]) {
        if (布.width !== 像宽 || 布.height !== 像高) {
          布.width = 像宽;
          布.height = 像高;
        }
      }
      遮罩层上.setTransform(1, 0, 0, 1, 0, 0);
      遮罩层上.clearRect(0, 0, 像宽, 像高);
      遮罩层上.setTransform(dpr, 0, 0, dpr, 0, 0);
      遮罩线上.setTransform(1, 0, 0, 1, 0, 0);
      遮罩线上.clearRect(0, 0, 像宽, 像高);
      遮罩线上.setTransform(dpr, 0, 0, dpr, 0, 0);

      const 路径 = new Path2D();
      let 画了 = false;
      const 旧模型 = 模型, 旧参数 = 参数;
      try {
        for (const 罩 of 面遮罩们) {
          const 层 = 层表.get(罩.层id);
          if (!层 || !层.模型 || !层.可见) continue;
          模型 = 层.模型; 参数 = 层.摆位;
          const 洞们 = 罩.洞 || [];
          let 片们 = null;
          let 试过球 = false;
          if (!投影项.球 && 组需要球面(层, 罩.环, 洞们)) {
            试过球 = true;
            片们 = 取球面屏幕片(层, 罩.环, 洞们);
          }
          if (!片们) {
            const 环们 = [罩.环, ...洞们];
            const 屏们 = [];
            let 缺 = false;
            for (const 环 of 环们) {
              const 屏 = 整环屏(环, 经纬到屏幕);
              if (!屏) { 缺 = true; break; }
              屏们.push(屏);
            }
            if (!缺) 片们 = 屏们;
          }
          // 非问题环也可能因为稀疏接缝点被快速路径拒绝；再试一次球面兜底。
          if (!片们 && !试过球 && !投影项.球) 片们 = 取球面屏幕片(层, 罩.环, 洞们);
          if (!片们) continue;
          const 单路径 = new Path2D();
          for (const 片 of 片们) {
            if (!片 || 片.length < 2) continue;
            单路径.moveTo(片[0][0], 片[0][1]);
            for (let i = 1; i < 片.length; i++) 单路径.lineTo(片[i][0], 片[i][1]);
            单路径.closePath();
            路径.moveTo(片[0][0], 片[0][1]);
            for (let i = 1; i < 片.length; i++) 路径.lineTo(片[i][0], 片[i][1]);
            路径.closePath();
          }
          遮罩层上.fillStyle = 遮罩色;
          遮罩层上.fill(单路径, 'evenodd');
          画了 = true;
        }
      } finally {
        模型 = 旧模型; 参数 = 旧参数;
      }
      if (画了) {
        遮罩线上.strokeStyle = 遮罩色;
        遮罩线上.lineWidth = 2;
        遮罩线上.stroke(路径);
      }
      遮罩路径 = 画了 ? 路径 : null;
    }
    if (!遮罩路径 || !遮罩层画布 || !遮罩线画布) return;
    上.save();
    上.globalAlpha = 配色.遮罩透明;
    上.drawImage(遮罩层画布, 0, 0, 宽, 高);
    上.globalAlpha = 1;
    上.drawImage(遮罩线画布, 0, 0, 宽, 高);
    上.restore();
  }

  /* ── 线工具：点线只生成临时遮罩，右键选色，确认后才写级色 ── */

  let 线遮罩们 = [];          // [{ 层id, 链 }]：链是源层自己的模型坐标数组
  let 线上次色 = '#3a342a';

  function 清线遮罩(重画) {
    线遮罩们 = [];
    if (重画) 画();
  }

  // 跨层找线：按各层自己的摆位投影，阈值 8px；不依赖当前选中层
  function 找线层(px, py) {
    const 旧模型 = 模型, 旧参数 = 参数;
    let 近 = null, 最 = 8;
    for (let k = 图层表.length - 1; k >= 0; k--) {
      const 层 = 图层表[k];
      if (!层.可见 || !层.模型) continue;
      模型 = 层.模型; 参数 = 层.摆位;
      const 环们 = 层.模型.环;
      for (const 链 of 环们.concat(层.模型.开线)) {
        const 是环 = 环们.indexOf(链) >= 0;
        let 前 = null, 首 = null;
        for (const p of 链) {
          const s = 平面到屏幕(p);
          if (!s) { 前 = null; continue; }
          if (!首) 首 = s;
          if (前) {
            const d = 到线段(px, py, 前, s);
            if (d < 最) { 最 = d; 近 = { 层, 链 }; }
          }
          前 = s;
        }
        if (是环 && 首 && 前 && 链.length > 2) {
          const d = 到线段(px, py, 前, 首);
          if (d < 最) { 最 = d; 近 = { 层, 链 }; }
        }
      }
    }
    模型 = 旧模型; 参数 = 旧参数;
    return 近;
  }

  function 线遮罩命中(px, py) {
    const 中 = 找线层(px, py);
    if (!中) return -1;
    return 线遮罩们.findIndex((x) => x.层id === 中.层.id && x.链 === 中.链);
  }

  function 画线遮罩() {
    if (!线遮罩们.length) return;
    const 旧模型 = 模型, 旧参数 = 参数;
    const 描 = (屏, 色, 宽) => {
      上.strokeStyle = 色; 上.lineWidth = 宽;
      for (const 片 of 拆接缝(屏)) {
        if (片.length < 2) continue;
        上.beginPath();
        上.moveTo(片[0][0], 片[0][1]);
        for (let i = 1; i < 片.length; i++) 上.lineTo(片[i][0], 片[i][1]);
        上.stroke();
      }
    };
    上.save();
    上.lineJoin = 'round'; 上.lineCap = 'round';
    for (const 罩 of 线遮罩们) {
      const 层 = 图层表.find((l) => l.id === 罩.层id);
      if (!层 || !层.模型) continue;
      模型 = 层.模型; 参数 = 层.摆位;
      const 是环 = 层.模型.环.indexOf(罩.链) >= 0;
      const 屏 = 加密链(罩.链, 是环).map(平面到屏幕);
      if (屏.some((q) => !q)) continue;
      // 模型.环 不重复存首点，最后一条边靠 closePath 画；线遮罩也必须补上，
      // 否则选中环时只高亮前 n-1 条边，看起来像环没闭合。
      if (是环 && 屏.length > 2) 屏.push(屏[0]);
      描(屏, 'rgba(250,246,238,0.95)', 5.5);
      描(屏, 配色.强调, 2.6);
    }
    上.restore();
    模型 = 旧模型; 参数 = 旧参数;
  }

  // 一次选色：把选中的链复制成一个新线层，再从源层删掉这些链，避免两份线并存。
  // 若填了线名，再按面的命名规则在线上生成一个大号地点层。
  function 提交线遮罩(色, 指定名 = '') {
    const 罩们 = 线遮罩们;
    const 层 = 建线层(罩们, 色, 指定名);
    线上次色 = 色;
    线遮罩们 = [];
    高亮链 = null; 高亮层 = null;
    if (!层) { 画(); return 0; }
    const 名 = String(指定名 || '').trim();
    if (名) 确保线地点(层, 名);
    删源线链(罩们);
    选中底图 = false;
    设当前层(层.id);
    记历史();
    刷空态();
    刷图层列表();
    画();
    return 1;
  }

  function 开线遮罩色板() {
    if (!线遮罩们.length) return false;
    色目标层 = null; 色链 = null; 色号 = -1; 色待建 = '线';
    旧色 = 线上次色;
    设面名模式(true, '', '线');
    设色态(旧色); 设标题('线的颜色');
    调色板.setAttribute('aria-label', '线的名称与颜色');
    同步色界面(); 刷记忆色(); 画盘();
    调色板.hidden = false;
    requestAnimationFrame(() => {
      if (!调色板.hidden && 色待建 === '线' && 面名输入) {
        面名输入.focus();
        面名输入.select();
      }
    });
    return true;
  }

  /* ── 绘制工具：放置点、拖出折线、右键收尾/删点/断边 ── */

  function 链类(链) {
    if (模型.环.indexOf(链) >= 0) return '环';
    if (模型.开线.indexOf(链) >= 0) return '开线';
    return null;
  }

  function 找边(px, py) {
    if (!模型) return null;
    let 近 = null, 最 = 8;
    const 扫 = (链, 闭合, 类) => {
      const n = 链.length;
      for (let i = 0; i < (闭合 ? n : n - 1); i++) {
        const a = 平面到屏幕(链[i]);
        const b = 平面到屏幕(链[(i + 1) % n]);
        if (!a || !b) continue;
        const d = 到线段(px, py, a, b);
        if (d < 最) { 最 = d; 近 = { 链, 位: i, 闭合, 类 }; }
      }
    };
    for (const 链 of 模型.环) 扫(链, true, '环');
    for (const 链 of 模型.开线) 扫(链, false, '开线');
    return 近;
  }

  // 沿已有线的顶点图找一条路径（用于并环：终点和起点通过已有边连起来）
  function 找路径(起项, 终项) {
    if (!模型 || !起项 || !终项) return null;
    const 链们 = 模型.开线;
    if (!链们.length) return null;
    const 容 = 1e-6 * Math.max(1, 模型.元.宽 || 0, 模型.元.高 || 0);
    const 同 = (a, b) => Math.hypot(a[0] - b[0], a[1] - b[1]) <= 容;
    const 表 = new Map();
    链们.forEach((链, ci) => 链.forEach((p, vi) => 表.set(ci + ',' + vi, { p, ci, vi, 邻: [] })));
    const 连 = (a, b) => { const A = 表.get(a), B = 表.get(b); if (A && B) { A.邻.push(b); B.邻.push(a); } };
    链们.forEach((链, ci) => {
      for (let i = 0; i + 1 < 链.length; i++) 连(ci + ',' + i, ci + ',' + (i + 1));
    });
    // 关键：不同开线的端点重合时也要连起来，否则多条线补完缺口仍是一条条独立的线
    const 端 = [];
    链们.forEach((链, ci) => {
      if (链.length) { 端.push({ ci, vi: 0 }); 端.push({ ci, vi: 链.length - 1 }); }
    });
    for (let i = 0; i < 端.length; i++) {
      for (let j = i + 1; j < 端.length; j++) {
        const a = 端[i], b = 端[j];
        if (a.ci === b.ci) continue;
        if (同(链们[a.ci][a.vi], 链们[b.ci][b.vi])) 连(a.ci + ',' + a.vi, b.ci + ',' + b.vi);
      }
    }
    const 起 = 链们.indexOf(起项.链) + ',' + 起项.位;
    const 终 = 链们.indexOf(终项.链) + ',' + 终项.位;
    if (!表.has(起) || !表.has(终)) return null;
    const 前 = new Map([[终, null]]);
    const 队 = [终];
    while (队.length) {
      const 当 = 队.shift();
      if (当 === 起) break;
      for (const 邻 of 表.get(当).邻) if (!前.has(邻)) { 前.set(邻, 当); 队.push(邻); }
    }
    if (!前.has(起)) return null;
    const 路 = [];
    const 用 = new Set();
    let 当 = 起;
    while (当 !== null) {
      const 节 = 表.get(当);
      路.push(节.p);
      用.add(节.ci);
      当 = 前.get(当);
    }
    return { 点: 路, 链们: [...用].map((i) => 链们[i]) };
  }


  // 开线图里找任意闭环：端点重合的线也焊在一起。
  // 用于拖动画完最后一笔或右键收笔时，不依赖是否点中已有顶点。
  function 找闭环() {
    if (!模型 || !模型.开线 || 模型.开线.length < 2) return null;
    const 链们 = 模型.开线;
    const 容 = 1e-6 * Math.max(1, 模型.元.宽 || 0, 模型.元.高 || 0);
    const 屏同 = (a, b) => {
      const sa = 平面到屏幕(a), sb = 平面到屏幕(b);
      return !!(sa && sb && Math.hypot(sa[0] - sb[0], sa[1] - sb[1]) <= 3);
    };
    const 同 = (a, b) => Math.hypot(a[0] - b[0], a[1] - b[1]) <= 容 || 屏同(a, b);
    const 节点 = [];
    const 取节点 = (p) => {
      for (let i = 0; i < 节点.length; i++) if (同(节点[i], p)) return i;
      节点.push([p[0], p[1]]);
      return 节点.length - 1;
    };
    const 边们 = [];
    for (const 链 of 链们) {
      if (!链 || 链.length < 2) continue;
      边们.push({ 链, a: 取节点(链[0]), b: 取节点(链[链.length - 1]) });
    }
    if (边们.length < 3) return null;
    const 邻 = 节点.map(() => []);
    边们.forEach((e, i) => {
      邻[e.a].push(i);
      if (e.b !== e.a) 邻[e.b].push(i);
    });
    const 状 = new Array(节点.length).fill(0); // 0 未走 1 在栈 2 走完
    const 父 = new Array(节点.length).fill(-1);
    const 父边 = new Array(节点.length).fill(-1);
    for (let 根 = 0; 根 < 节点.length; 根++) {
      if (状[根]) continue;
      状[根] = 1;
      const 栈 = [{ 点: 根, 边: 0 }];
      while (栈.length) {
        const 顶 = 栈[栈.length - 1];
        if (顶.边 >= 邻[顶.点].length) {
          状[顶.点] = 2;
          栈.pop();
          continue;
        }
        const ei = 邻[顶.点][顶.边++];
        if (ei === 父边[顶.点]) continue;
        const e = 边们[ei];
        const 他 = e.a === 顶.点 ? e.b : e.a;
        if (状[他] === 1) {
          // 回边：树路径（他从…到当前点）+ 回边（当前点→他）构成环
          const 边序 = [];
          let y = 顶.点;
          while (y !== 他) {
            if (父边[y] < 0) break;
            边序.push(父边[y]);
            y = 父[y];
          }
          if (y !== 他) continue;
          边序.reverse();
          边序.push(ei);
          const 点 = [];
          const 用 = [];
          let 当 = 他;
          let 好 = true;
          for (const k of 边序) {
            const 边 = 边们[k];
            let 段, 下一;
            if (边.a === 当) { 段 = 边.链; 下一 = 边.b; }
            else if (边.b === 当) { 段 = 边.链.slice().reverse(); 下一 = 边.a; }
            else { 好 = false; break; }
            for (let i = 点.length ? 1 : 0; i < 段.length; i++) 点.push([段[i][0], 段[i][1]]);
            当 = 下一;
            用.push(边.链);
          }
          if (!好 || 用.length < 3 || 点.length < 3) continue;
          if (同(点[0], 点[点.length - 1])) 点.pop();
          if (点.length < 3) continue;
          return { 点, 链们: 用 };
        }
        if (状[他] === 0) {
          父[他] = 顶.点;
          父边[他] = ei;
          状[他] = 1;
          栈.push({ 点: 他, 边: 0 });
        }
      }
    }
    return null;
  }

  function 重绑绘制态() {
    if (!绘制态 || !绘制态.起 || !模型) return;
    const 起 = 绘制态.起;
    // 起笔点也可能落在已有环上；只认开线会把 起.链 判成失效并清空。
    if (起.链 && ((模型.开线 || []).includes(起.链) || (模型.环 || []).includes(起.链))) return;
    const 点 = 起.点 || (起.链 && 起.链[起.位]) || (绘制态.链 && 绘制态.链[0]);
    if (!点) { 绘制态.起 = null; return; }
    const 容 = 1e-6 * Math.max(1, 模型.元.宽 || 0, 模型.元.高 || 0);
    let 最 = null, 最距 = Infinity;
    for (const 链 of (模型.开线 || []).concat(模型.环 || [])) {
      for (let i = 0; i < 链.length; i++) {
        const d = Math.hypot(链[i][0] - 点[0], 链[i][1] - 点[1]);
        if (d < 最距) { 最距 = d; 最 = { 链, 位: i }; }
      }
    }
    if (!最 || 最距 > 容) { 绘制态.起 = null; return; }
    起.链 = 最.链;
    起.位 = 最.位;
    起.点 = [最.链[最.位][0], 最.链[最.位][1]];
  }

  // 顶点工具把开线的首尾拖到同一个点后，数据仍是「开线」；但视觉上已经闭合。
  // 这里把这种单链闭环（以及多条开线端点相接形成的闭环）真正提升成环。
  // 同一轮廓有时会同时存在「环」和一份错开一个顶点的开线副本（复制/降级/旧数据）。
  // 副本会盖住环，线工具/面工具命中时容易落到开线上，看起来就是「明明闭合却识别不出」。
  // 只删除与已有环逐点完全重合的开线，允许循环偏移和反向，形状不同的一律不动。
  function 去重开线副本() {
    if (!模型 || !模型.开线 || !模型.开线.length || !模型.环 || !模型.环.length) return false;
    const 容 = 1e-6 * Math.max(1, 模型.元.宽 || 0, 模型.元.高 || 0);
    const 同 = (a, b) => Math.hypot(a[0] - b[0], a[1] - b[1]) <= 容;
    for (let oi = 0; oi < 模型.开线.length; oi++) {
      const 开 = 模型.开线[oi];
      if (!开 || 开.length < 3) continue;
      for (let ri = 0; ri < 模型.环.length; ri++) {
        const 环 = 模型.环[ri];
        if (!环 || 环.length !== 开.length) continue;
        let 起 = -1;
        for (let k = 0; k < 环.length; k++) if (同(环[k], 开[0])) { 起 = k; break; }
        if (起 < 0) continue;
        for (const 向 of [1, -1]) {
          let 好 = true;
          for (let i = 0; i < 开.length; i++) {
            if (!同(环[(起 + 向 * i + 环.length) % 环.length], 开[i])) { 好 = false; break; }
          }
          if (!好) continue;
          if (window.__诊断记) window.__诊断记('去重开线:前', { 开线长: 开.length, 环长: 环.length, 环数: 模型.环.length, 开线数: 模型.开线.length });
          const 色 = 模型.级色 && 模型.级色.开线 ? 模型.级色.开线[oi] : null;
          模型.开线.splice(oi, 1);
          if (模型.级色 && 模型.级色.开线) 模型.级色.开线.splice(oi, 1);
          if (window.__诊断记) window.__诊断记('去重开线:后', { 环数: 模型.环.length, 开线数: 模型.开线.length, 色 });
          标几何脏(模型);
          记历史(); 刷空态(); 刷诊断(); 画();
          return true;
        }
      }
    }
    return false;
  }

  // 刷新时除了「单链首尾重合」和「开线端点互焊」，还要处理更常见的一种现场：
  // 一条由多段开线接成的大路径，两端其实都落在同一个已有环上（顶点或边中段）。
  // 这种形状视觉上已经闭合，但 找闭环 只遍历开线、只认端点完全相等，永远找不到。
  // 这里把开线连通分量抽成一条路径，再沿目标环的短弧补回起点，作为新环；
  // 源环保留，避免再出现「并环把原来的桥/边吃掉」。
  function 环上最近点(环, p) {
    if (!环 || 环.length < 2) return null;
    const 容 = 1e-6 * Math.max(1, 模型.元.宽 || 0, 模型.元.高 || 0);
    const sp = 平面到屏幕(p);
    const 屏距 = (q) => {
      const sq = 平面到屏幕(q);
      return sp && sq ? Math.hypot(sp[0] - sq[0], sp[1] - sq[1]) : Infinity;
    };
    let 最 = null;
    for (let i = 0; i < 环.length; i++) {
      const a = 环[i], b = 环[(i + 1) % 环.length];
      const dx = b[0] - a[0], dy = b[1] - a[1], 长2 = dx * dx + dy * dy;
      let t = 长2 > 1e-30 ? ((p[0] - a[0]) * dx + (p[1] - a[1]) * dy) / 长2 : 0;
      t = Math.max(0, Math.min(1, t));
      const q = [a[0] + t * dx, a[1] + t * dy];
      const 模 = Math.hypot(p[0] - q[0], p[1] - q[1]);
      const 屏 = 屏距(q);
      if (模 <= 容 || 屏 <= 3) {
        const 距 = Math.min(模 / Math.max(容, 1e-12), 屏 / 3);
        if (!最 || 距 < 最.距) 最 = { 环, 段: i, t, 点: q, 距 };
      }
    }
    return 最;
  }

  function 收束开线到环() {
    if (!模型 || !模型.环 || !模型.环.length || !模型.开线 || 模型.开线.length < 2) return false;
    const 容 = 1e-6 * Math.max(1, 模型.元.宽 || 0, 模型.元.高 || 0);
    const 同 = (a, b) => Math.hypot(a[0] - b[0], a[1] - b[1]) <= 容;
    const 节点 = [];
    const 取节点 = (p) => {
      for (let i = 0; i < 节点.length; i++) if (同(节点[i], p)) return i;
      节点.push([p[0], p[1]]);
      return 节点.length - 1;
    };
    const 边们 = [];
    for (const 链 of 模型.开线) {
      if (!链 || 链.length < 2) continue;
      // 退化自环（两点且首尾同点）不参与路径；长自环留给 收束闭环 的单链分支。
      if (同(链[0], 链[链.length - 1])) continue;
      const a = 取节点(链[0]), b = 取节点(链[链.length - 1]);
      if (a !== b) 边们.push({ 链, a, b });
    }
    if (边们.length < 1) return false;
    const 邻 = 节点.map(() => []);
    边们.forEach((e, i) => { 邻[e.a].push(i); 邻[e.b].push(i); });
    const 走过 = new Set();
    for (let 起边 = 0; 起边 < 边们.length; 起边++) {
      if (走过.has(起边)) continue;
      // 收集一个连通分量
      const 边集 = [], 点集 = new Set(), 栈 = [起边];
      走过.add(起边);
      while (栈.length) {
        const ei = 栈.pop();
        const e = 边们[ei];
        边集.push(ei); 点集.add(e.a); 点集.add(e.b);
        for (const n of [e.a, e.b]) {
          for (const k of 邻[n]) if (!走过.has(k)) { 走过.add(k); 栈.push(k); }
        }
      }
      const 自由 = [...点集].filter((n) => 邻[n].filter((k) => 边集.includes(k)).length === 1);
      if (自由.length !== 2) continue;
      // 从自由端沿分量的度 2 节点走成一条路径
      const 序链 = [], 点 = [];
      let 当 = 自由[0], 前 = -1;
      while (true) {
        let 下边 = -1;
        for (const k of 邻[当]) {
          if (k === 前 || !边集.includes(k)) continue;
          下边 = k; break;
        }
        if (下边 < 0) break;
        const e = 边们[下边];
        const 他 = e.a === 当 ? e.b : e.a;
        const 段 = e.链[0] && 同(e.链[0], 节点[当]) ? e.链 : e.链.slice().reverse();
        for (let i = 点.length ? 1 : 0; i < 段.length; i++) 点.push([段[i][0], 段[i][1]]);
        序链.push(e.链);
        前 = 下边; 当 = 他;
        if (当 === 自由[1]) break;
      }
      // 只接受一条干净的路径；有分叉的分量说明用户还没画成单一轮廓。
      if (当 !== 自由[1] || 序链.length !== 边集.length || 点.length < 3) continue;
      let 附起 = null, 附止 = null;
      for (const 环 of 模型.环) {
        const x = 环上最近点(环, 点[0]);
        const y = 环上最近点(环, 点[点.length - 1]);
        if (x && y) { 附起 = x; 附止 = y; break; }
      }
      if (!附起 || !附止 || 附起.环 !== 附止.环) continue;
      const 环 = 附起.环;
      // 把两个落点插进环的副本，拆成两段弧
      const 插 = [];
      for (const 附 of [附起, 附止]) {
        if (附.段 >= 0 && 附.t > 1e-9 && 附.t < 1 - 1e-9) 插.push(附);
      }
      插.sort((x, y) => y.段 - x.段 || y.t - x.t);
      const 环副本 = 环.slice();
      for (const 附 of 插) 环副本.splice(附.段 + 1, 0, [附.点[0], 附.点[1]]);
      const 找位 = (q) => {
        let 最 = -1, 最距 = Infinity;
        for (let i = 0; i < 环副本.length; i++) {
          const d = Math.hypot(环副本[i][0] - q[0], 环副本[i][1] - q[1]);
          if (d < 最距) { 最距 = d; 最 = i; }
        }
        return 最;
      };
      const i起 = 找位(附起.点), i止 = 找位(附止.点);
      if (i起 < 0 || i止 < 0 || i起 === i止) continue;
      const 顺 = [], 逆 = [];
      for (let i = i起; ; i = (i + 1) % 环副本.length) {
        顺.push(环副本[i]);
        if (i === i止) break;
        if (顺.length > 环副本.length + 1) break;
      }
      for (let i = i起; ; i = (i - 1 + 环副本.length) % 环副本.length) {
        逆.push(环副本[i]);
        if (i === i止) break;
        if (逆.length > 环副本.length + 1) break;
      }
      const 长 = (弧) => {
        let L = 0;
        for (let i = 1; i < 弧.length; i++) L += Math.hypot(弧[i][0] - 弧[i - 1][0], 弧[i][1] - 弧[i - 1][1]);
        return L;
      };
      const 弧 = 长(顺) <= 长(逆) ? 顺 : 逆;
      // 新环 = 开线路径（起点→终点）+ 环的短弧（终点→起点，去掉重复的终点和起点）
      点[0] = [附起.点[0], 附起.点[1]];
      点[点.length - 1] = [附止.点[0], 附止.点[1]];
      const 新环 = 点.slice();
      for (let i = 1; i < 弧.length - 1; i++) 新环.push([弧[i][0], 弧[i][1]]);
      if (新环.length < 3) continue;
      if (window.__诊断记) window.__诊断记('开线到环:前', { 链数: 序链.length, 路径点: 点.length, 环长: 环.length, 弧长: 弧.length, 环数: 模型.环.length, 开线数: 模型.开线.length });
      提交环(新环, 序链);
      // 容差吸附会把端点挪到环边上，提交环的「每个点都在环上」守卫按模型精确距离可能
      // 认不出源线，导致同一条路径在自动修复循环里反复生成小环。这里按路径成员强制清掉。
      for (const 链 of 序链) {
        const i = 模型.开线.indexOf(链);
        if (i < 0) continue;
        模型.开线.splice(i, 1);
        if (模型.级色 && 模型.级色.开线) 模型.级色.开线.splice(i, 1);
      }
      标几何脏(模型);
      if (window.__诊断记) window.__诊断记('开线到环:后', { 环长: 新环.length, 环数: 模型.环.length, 开线数: 模型.开线.length });
      return true;
    }
    return false;
  }

  function 收束闭环() {
    if (去重开线副本()) return true;
    if (!模型 || !模型.开线 || !模型.开线.length) return false;
    const 容 = 1e-6 * Math.max(1, 模型.元.宽 || 0, 模型.元.高 || 0);
    const 同 = (a, b) => Math.hypot(a[0] - b[0], a[1] - b[1]) <= 容;
    // 屏幕上也允许 3px 的收笔误差：右键收笔/顶点拖动常常只差一两个像素，
    // 数据上却仍是开线，线工具和面工具都会认不出来。
    const 屏同 = (a, b) => {
      const sa = 平面到屏幕(a), sb = 平面到屏幕(b);
      return !!(sa && sb && Math.hypot(sa[0] - sb[0], sa[1] - sb[1]) <= 3);
    };
    for (let i = 0; i < 模型.开线.length; i++) {
      const 链 = 模型.开线[i];
      if (!链 || 链.length < 4 || !(同(链[0], 链[链.length - 1]) || 屏同(链[0], 链[链.length - 1]))) continue;
      const 环 = 链.slice(0, -1).map((p) => [p[0], p[1]]);
      if (环.length < 3) continue;
      if (window.__诊断记) window.__诊断记('收束闭环:前', { i, 链长: 链.length, 环长: 环.length, 环数: 模型.环.length, 开线数: 模型.开线.length });
      const 色 = 模型.级色 && 模型.级色.开线 ? 模型.级色.开线[i] : null;
      模型.开线.splice(i, 1);
      if (模型.级色 && 模型.级色.开线) 模型.级色.开线.splice(i, 1);
      加环挂面组(模型, 环, 色);
      清除链上重合注记([环]);
      标几何脏(模型);
      if (window.__诊断记) window.__诊断记('收束闭环:后', { 环长: 环.length, 环数: 模型.环.length, 开线数: 模型.开线.length });
      记历史(); 刷空态(); 刷诊断(); 画();
      return true;
    }
    if (收束开线到环()) return true;
    const r = 找闭环();
    if (r) {
      提交环(r.点, r.链们);
      // 端点只差几像素时，提交环的精确距离守卫可能认不出源线；这里按图上的成员强制清掉。
      for (const 链 of r.链们) {
        const i = 模型.开线.indexOf(链);
        if (i < 0) continue;
        模型.开线.splice(i, 1);
        if (模型.级色 && 模型.级色.开线) 模型.级色.开线.splice(i, 1);
      }
      标几何脏(模型);
      return true;
    }
    return false;
  }

  // 刷新/读取缓存后自动扫描全部图层：把「数据上首尾已重合但仍是开线」的链收成环，
  // 并清掉与已有环完全重合的开线副本。批量期间不逐条记历史，结束后由调用方重建基线。
  function 自动修复闭环() {
    if (!图层表 || !图层表.length) return 0;
    const 原模型 = 模型, 原参数 = 参数;
    let 总 = 0;
    自动修复中 = true;
    try {
      for (const 层 of 图层表) {
        if (!层 || !层.模型) continue;
        模型 = 层.模型;
        参数 = 层.摆位;
        for (let k = 0; k < 256; k++) {
          if (!收束闭环()) break;
          总++;
        }
      }
    } finally {
      模型 = 原模型;
      参数 = 原参数;
      自动修复中 = false;
    }
    if (总) {
      刷空态(); 刷诊断(); 画(); 保存();
      if (window.__诊断记) window.__诊断记('刷新自动修复', { 处理数: 总, 环数: 模型 ? 模型.环.length : 0, 开线数: 模型 ? 模型.开线.length : 0 });
    }
    return 总;
  }

  function 提交环(环, 用链) {
    if (!环 || 环.length < 3 || !模型) { 绘制态 = null; 画(); return; }
    if (window.__诊断记) window.__诊断记('提交环:前', { 环长: 环.length, 用链数: (用链 || []).length, 环数: 模型.环.length, 开线数: 模型.开线.length });
    // 先把新环去重、校验完，再动源开线。旧实现先 splice 后检查，
    // 闭合退化时源线已经被删、环却没建，用户看到的就是「并环把开线吃掉了」。
    const 净 = [];
    for (const q of 环) {
      if (!净.length || Math.hypot(q[0] - 净[净.length - 1][0], q[1] - 净[净.length - 1][1]) > 1e-7) 净.push([q[0], q[1]]);
    }
    if (净.length < 3) { 绘制态 = null; 画(); return; }
    const 用 = [], 见 = new Set();
    for (const 链 of (用链 || [])) {
      if (!链 || 见.has(链)) continue;
      const i = 模型.开线.indexOf(链);
      if (i >= 0) { 见.add(链); 用.push({ 链, i }); }
    }
    // 只有「源开线的每一个点都确实落在新环上」才允许删除这条源线。
    // 找路径在端点重合/多条短线并存时可能只回传两个端点，旧实现会把一条
    // 带中间点的开线整条删掉、环里却没有它的形状——用户看到的就是并环吃线。
    const 容 = 1e-6 * Math.max(1, 模型.元.宽 || 0, 模型.元.高 || 0);
    const 点段距 = (p, a, b) => {
      const dx = b[0] - a[0], dy = b[1] - a[1];
      const 长2 = dx * dx + dy * dy;
      if (长2 <= 1e-30) return Math.hypot(p[0] - a[0], p[1] - a[1]);
      let t = ((p[0] - a[0]) * dx + (p[1] - a[1]) * dy) / 长2;
      t = Math.max(0, Math.min(1, t));
      return Math.hypot(p[0] - (a[0] + t * dx), p[1] - (a[1] + t * dy));
    };
    const 在环上 = (p) => {
      for (let i = 0; i < 净.length; i++) {
        const a = 净[i], b = 净[(i + 1) % 净.length];
        if (点段距(p, a, b) <= 容) return true;
      }
      return false;
    };
    const 删 = [], 留 = [];
    for (const 项 of 用) {
      const 链 = 项.链;
      if (链 && 链.every(在环上)) 删.push(项);
      else 留.push(项);
    }
    let 色 = null;
    if (删.length && 模型.级色 && 模型.级色.开线) 色 = 模型.级色.开线[删[0].i];
    for (const { i } of 删.slice().sort((a, b) => b.i - a.i)) {
      模型.开线.splice(i, 1);
      if (模型.级色 && 模型.级色.开线) 模型.级色.开线.splice(i, 1);
    }
    加环挂面组(模型, 净, 色);
    清除链上重合注记([净]);
    绘制态 = null;
    标几何脏(模型);
    设选中态(true, false);
    if (window.__诊断记) window.__诊断记('提交环:后', { 净长: 净.length, 用数: 用.length, 删数: 删.length, 留数: 留.length, 留长: 留.map((x) => x.链.length), 环数: 模型.环.length, 开线数: 模型.开线.length });
    记历史(); 刷空态(); 刷诊断(); 画();
  }

  // 把一条已有开线从「开线」移到「环」：两端被桥接后就是闭合区域。
  // 新链可能只含起点（直接补缺口），也可能含用户最后一笔的中间点；两种都要保留。
  // 环 = 新链 + 原开线（从终点回到起点，去掉重复的终点/起点），级色跟着搬。
  function 闭合并环(链, 新链) {
    if (!模型 || !链) return false;
    const i = 模型.开线.indexOf(链);
    if (i < 0 || 链.length < 3) return false;
    const 尾 = 新链 && 新链.length ? 新链[新链.length - 1] : 链[链.length - 1];
    const 同 = (a, b) => Math.hypot(a[0] - b[0], a[1] - b[1]) < 1e-9;
    // 原开线必须从「终点」出发、回到「起点」；两端都已在新链里，只取中间点接到新链末尾
    const 从尾起 = 同(链[0], 尾) ? 链 : 链.slice().reverse();
    const 环 = (新链 && 新链.length ? 新链.slice() : [链[链.length - 1]]).concat(从尾起.slice(1, -1));
    if (环.length < 3) return false;
    const 色 = 模型.级色 && 模型.级色.开线 ? 模型.级色.开线[i] : null;
    if (window.__诊断记) window.__诊断记('闭合并环:前', { 链长: 链.length, 环长: 环.length, 环数: 模型.环.length, 开线数: 模型.开线.length });
    模型.开线.splice(i, 1);
    if (模型.级色 && 模型.级色.开线) 模型.级色.开线.splice(i, 1);
    加环挂面组(模型, 环, 色);
    清除链上重合注记([环]);
    绘制态 = null;
    标几何脏(模型);
    if (window.__诊断记) window.__诊断记('闭合并环:后', { 环长: 环.length, 环数: 模型.环.length, 开线数: 模型.开线.length });
    记历史(); 刷空态(); 刷诊断(); 画();
    return true;
  }

  // 同一个环上的两个顶点之间画了一条新链：新链自己成环，
  // 但闭合时沿源环两端点之间的「短弧」走。源环保留，两个环共享
  // 这条短弧（可能是多段），桥就不会只剩一条新拉的直边。
  function 沿短弧成环(环, 起位, 止位, 新链) {
    if (!模型 || !环 || !新链 || 新链.length < 2) return false;
    const n = 环.length;
    if (n < 3) return false;
    const 环i = 模型.环.indexOf(环);
    if (环i < 0) return false;
    const 容 = 1e-6 * Math.max(1, 模型.元.宽 || 0, 模型.元.高 || 0);
    const 同 = (a, b) => Math.hypot(a[0] - b[0], a[1] - b[1]) <= 容;
    let P = 新链.map((p) => [p[0], p[1]]);
    if (!同(P[0], 环[起位])) P.reverse();
    if (!同(P[0], 环[起位]) || !同(P[P.length - 1], 环[止位])) return false;

    const 顺 = (止位 - 起位 + n) % n;
    const 逆 = (起位 - 止位 + n) % n;
    const 补 = [];
    if (顺 <= 逆) {
      // 起→止的短弧是顺向；从止位逆向走回起位，补上这段短弧。
      for (let k = 1; k < n; k++) {
        const idx = (止位 - k + n) % n;
        if (idx === 起位) break;
        补.push(环[idx]);
      }
    } else {
      // 起→止的短弧是逆向；从止位顺向走回起位，补上这段短弧。
      for (let k = 1; k < n; k++) {
        const idx = (止位 + k) % n;
        if (idx === 起位) break;
        补.push(环[idx]);
      }
    }

    const 净 = [];
    for (const p of P.concat(补)) {
      if (!净.length || !同(净[净.length - 1], p)) 净.push([p[0], p[1]]);
    }
    while (净.length > 1 && 同(净[0], 净[净.length - 1])) 净.pop();
    if (净.length < 3) return false;

    const 色 = 模型.级色 && 模型.级色.环 ? 模型.级色.环[环i] : null;
    if (window.__诊断记) window.__诊断记('沿短弧成环:前', { 环长: 环.length, 新链长: 新链.length, 短弧: 顺 <= 逆 ? 顺 : 逆, 环数: 模型.环.length, 开线数: 模型.开线.length });
    加环挂面组(模型, 净, 色);
    清除链上重合注记([净]);
    绘制态 = null;
    标几何脏(模型);
    if (window.__诊断记) window.__诊断记('沿短弧成环:后', { 净长: 净.length, 环数: 模型.环.length, 开线数: 模型.开线.length });
    记历史(); 刷空态(); 刷诊断(); 画();
    return true;
  }

  // 已有环 + 开线端点相接：从环顶点 S 起笔、落到开线端点 E，
  // 而开线的另一端 T 也接在同一个环上。把「S→E 的新笔 + E→T 的开线
  // + T→S 的环上短弧（通常就是桥边）」合成一个新环；源环保留，
  // 新环与源环共享 T→S 这条边。取短弧是为了不让桥边被替换掉。
  function 合并环与开线(自, 目) {
    if (!模型 || !绘制态 || !绘制态.起 || !自) return false;
    const 起 = 绘制态.起;
    const 起在环 = (模型.环 || []).includes(起.链);
    const 起在开线 = (模型.开线 || []).includes(起.链);
    const 落在环 = (模型.环 || []).includes(自.链);
    const 落在开线 = (模型.开线 || []).includes(自.链);
    let 环, 环位, 开线, 开位;
    if (起在环 && 落在开线) {
      环 = 起.链; 环位 = 起.位; 开线 = 自.链; 开位 = 自.位;
    } else if (起在开线 && 落在环) {
      环 = 自.链; 环位 = 自.位; 开线 = 起.链; 开位 = 起.位;
    } else {
      return false;
    }
    if (!环 || !开线 || 环.length < 3 || 开线.length < 2) return false;
    if (开位 !== 0 && 开位 !== 开线.length - 1) return false;
    const 容 = 1e-6 * Math.max(1, 模型.元.宽 || 0, 模型.元.高 || 0);
    const 同 = (a, b) => Math.hypot(a[0] - b[0], a[1] - b[1]) <= 容;
    const S = 环[环位];
    const E = 开线[开位];
    const T = 开线[开位 === 0 ? 开线.length - 1 : 0];
    if (!S || !E || !T || 同(E, T)) return false;
    let T位 = -1;
    for (let i = 0; i < 环.length; i++) if (同(环[i], T)) { T位 = i; break; }
    if (T位 < 0) return false;

    // 当前这一笔：从用户起笔点连到刚点中的端点；统一成 S→E。
    const P = [];
    for (const p of 绘制态.链) {
      if (!P.length || !同(P[P.length - 1], p)) P.push([p[0], p[1]]);
    }
    if (!P.length) return false;
    // 当前链还不含刚点中的顶点：先补上，再统一成 S→E。
    if (目 && (!P.length || !同(P[P.length - 1], 目))) P.push([目[0], 目[1]]);
    if (!同(P[0], S)) {
      P.reverse();
      if (!同(P[0], S)) return false;
    }
    if (!同(P[P.length - 1], E)) P.push([E[0], E[1]]);
    if (P.length < 2) return false;

    // 开线统一成 E→T，去掉开头重复的 E。
    let 开向;
    if (同(开线[0], E)) 开向 = 开线;
    else if (同(开线[开线.length - 1], E)) 开向 = 开线.slice().reverse();
    else return false;
    if (!同(开向[开向.length - 1], T)) return false;

    const n = 环.length;
    const 弧 = [];
    if (T位 !== 环位) {
      const 顺 = (环位 - T位 + n) % n;
      const 逆 = (T位 - 环位 + n) % n;
      // 源环保留，新环只借 T→S 的短弧（通常就是那条桥边）闭合；
      // 取长弧会把桥边替换掉，用户会看到“桥消失了”。
      if (顺 <= 逆) {
        for (let k = 1; k < 顺; k++) 弧.push(环[(T位 + k) % n]);
      } else {
        for (let k = 1; k < 逆; k++) 弧.push(环[(T位 - k + n) % n]);
      }
    }
    const 净 = [];
    for (const p of P.concat(开向.slice(1), 弧)) {
      if (!净.length || !同(净[净.length - 1], p)) 净.push([p[0], p[1]]);
    }
    while (净.length > 1 && 同(净[0], 净[净.length - 1])) 净.pop();
    if (净.length < 3) return false;

    const 环i = 模型.环.indexOf(环);
    const 开i = 模型.开线.indexOf(开线);
    if (环i < 0 || 开i < 0) return false;
    const 环色 = 模型.级色 && 模型.级色.环 ? 模型.级色.环[环i] : null;
    const 开色 = 模型.级色 && 模型.级色.开线 ? 模型.级色.开线[开i] : null;
    if (window.__诊断记) window.__诊断记('环线合并:前', { 环长: 环.length, 开线长: 开线.length, 环数: 模型.环.length, 开线数: 模型.开线.length });
    // 源环不删，新环只借它的一条边（短弧/桥边）与开线闭合成另一个环；
    // 这样桥边不会因为并环而消失。
    模型.开线.splice(开i, 1);
    if (模型.级色 && 模型.级色.开线) 模型.级色.开线.splice(开i, 1);
    加环挂面组(模型, 净, 环色 == null ? 开色 : 环色);
    清除链上重合注记([净]);
    绘制态 = null;
    标几何脏(模型);
    if (window.__诊断记) window.__诊断记('环线合并:后', { 净长: 净.length, 环数: 模型.环.length, 开线数: 模型.开线.length, 保留源环: true });
    记历史(); 刷空态(); 刷诊断(); 画();
    return true;
  }

  // 开线/环已经拥有这个顶点时，孤立点只是盖在线上的小圆。
  // 进绘制工具时先做一次全模型清理，旧工程里遗留的小圆也能自动收起。
  function 清除全模型重合注记() {
    if (!模型 || !Array.isArray(模型.注记) || !模型.注记.length) return false;
    const 链们 = (模型.环 || []).concat(模型.开线 || []);
    if (!链们.length) return false;
    const 容 = 1e-6 * Math.max(1, 模型.元.宽 || 0, 模型.元.高 || 0);
    const 格 = Math.max(容, 1e-9);
    const 键 = (p) => Math.round(p[0] / 格) + ',' + Math.round(p[1] / 格);
    const 有 = new Set();
    for (const 链 of 链们) {
      for (const p of 链 || []) if (Array.isArray(p)) 有.add(键(p));
    }
    if (!有.size) return false;
    let 删 = false;
    for (let i = 模型.注记.length - 1; i >= 0; i--) {
      const p = 模型.注记[i];
      if (!Array.isArray(p)) continue;
      const gx = Math.round(p[0] / 格), gy = Math.round(p[1] / 格);
      let 合 = false;
      for (let dx = -1; dx <= 1 && !合; dx++) {
        for (let dy = -1; dy <= 1; dy++) {
          if (有.has((gx + dx) + ',' + (gy + dy))) { 合 = true; break; }
        }
      }
      if (合) { 模型.注记.splice(i, 1); 删 = true; }
    }
    return 删;
  }

  // 开线/环已经画出这些顶点或边时，原「孤立点」只是盖在线上的小圆。
  // 合成后把这些重复注记清掉，避免闭合后还留一个点无法收起。
  function 清除链上重合注记(链们) {
    if (!模型 || !Array.isArray(模型.注记) || !模型.注记.length) return false;
    if (!Array.isArray(链们) || !链们.length) return false;
    const 容 = 1e-6 * Math.max(1, 模型.元.宽 || 0, 模型.元.高 || 0);
    const 点段距 = (p, a, b) => {
      const dx = b[0] - a[0], dy = b[1] - a[1];
      const 长2 = dx * dx + dy * dy;
      if (长2 <= 1e-30) return Math.hypot(p[0] - a[0], p[1] - a[1]);
      let t = ((p[0] - a[0]) * dx + (p[1] - a[1]) * dy) / 长2;
      t = Math.max(0, Math.min(1, t));
      return Math.hypot(p[0] - (a[0] + t * dx), p[1] - (a[1] + t * dy));
    };
    const 重合 = (p) => {
      for (const 链 of 链们) {
        if (!Array.isArray(链) || 链.length < 2) continue;
        for (let i = 0; i < 链.length; i++) {
          if (Math.hypot(p[0] - 链[i][0], p[1] - 链[i][1]) <= 容) return true;
          if (i + 1 < 链.length && 点段距(p, 链[i], 链[i + 1]) <= 容) return true;
        }
        if (链.length >= 3 && 点段距(p, 链[链.length - 1], 链[0]) <= 容) return true;
      }
      return false;
    };
    let 删 = false;
    for (let i = 模型.注记.length - 1; i >= 0; i--) {
      const p = 模型.注记[i];
      if (!Array.isArray(p)) continue;
      if (重合(p)) { 模型.注记.splice(i, 1); 删 = true; }
    }
    return 删;
  }

  function 提交绘制(闭合) {
    if (!绘制态 || !模型) { 绘制态 = null; return; }
    if (window.__诊断记) window.__诊断记('提交绘制:前', { 闭合, 链长: 绘制态.链.length, 环数: 模型.环.length, 开线数: 模型.开线.length });
    const 链 = 绘制态.链;
    const 起于已有 = !!绘制态.起;
    绘制态 = null;
    if (链.length < 2) {
      const 容 = 1e-6 * Math.max(1, 模型.元.宽 || 0, 模型.元.高 || 0);
      const 已有 = 模型.注记.some((p) => Array.isArray(p)
        && Math.hypot(p[0] - 链[0][0], p[1] - 链[0][1]) <= 容);
      // 从已有顶点点一下再右键，只是收笔，不应在旁边落一个孤立小圆。
      if (!起于已有 && !已有) 模型.注记.push([链[0][0], 链[0][1]]);
      标几何脏(模型);
      设选中态(true, false);
      请求重定心(选中层, true);
      记历史(); 画(); 刷空态();
      return;
    }
    const 类 = 闭合 ? '环' : '开线';
    模型[类].push(链.map((p) => [p[0], p[1]]));
    模型.级色 = 模型.级色 || { 环: [], 开线: [] };
    模型.级色[类].push(null);
    清除链上重合注记([链]);
    标几何脏(模型);
    设选中态(true, false);
    if (window.__诊断记) window.__诊断记('提交绘制:后', { 闭合, 环数: 模型.环.length, 开线数: 模型.开线.length });
    // 新画的形状会改变实际包围盒：先重定心再记历史，撤销时回到正确原点。
    请求重定心(选中层, true);
    记历史(); 刷空态(); 刷诊断(); 画();
  }

  function 删顶点(点) {
    const 链 = 点.链, 位 = 点.位;
    const 类 = 链类(链);
    if (!类) return false;
    // 开线至少要留两个端点；环删到只剩两个点时自动降级成开线
    if (类 === '开线' && 链.length <= 2) {
      console.warn('开线至少保留 2 个顶点');
      return false;
    }
    if (类 === '环' && 链.length <= 3) {
      const i = 模型.环.indexOf(链);
      if (i < 0) return false;
      const 色 = 模型.级色 && 模型.级色.环 ? 模型.级色.环[i] : null;
      链.splice(位, 1);
      模型.环.splice(i, 1);
      if (模型.级色 && 模型.级色.环) 模型.级色.环.splice(i, 1);
      模型.开线.push(链);
      if (模型.级色 && 模型.级色.开线) 模型.级色.开线.push(色);
      标几何脏(模型);
      记历史(); 画(); 刷空态();
      return true;
    }
    链.splice(位, 1);
    标几何脏(模型);
    记历史(); 画(); 刷空态();
    return true;
  }

  // 双击线段：在指针处插入一个顶点；环的最后一段（末点→首点）也支持
  function 加点(边, px, py) {
    const 链 = 边.链, n = 链.length;
    const 位 = Math.max(0, Math.min(n - 1, 边.位));
    const a = 链[位], b = 链[(位 + 1) % n];
    const sa = 平面到屏幕(a), sb = 平面到屏幕(b);
    let 新 = null;
    if (sa && sb) {
      // 先求指针在屏幕线段上的垂足，再把垂足反算回模型坐标：
      // 这样新点看起来就在原来的边上，不会因为指针对不准而鼓出一个尖角。
      const dx = sb[0] - sa[0], dy = sb[1] - sa[1];
      const 长2 = dx * dx + dy * dy;
      let t = 长2 ? ((px - sa[0]) * dx + (py - sa[1]) * dy) / 长2 : 0;
      t = Math.max(0, Math.min(1, t));
      const 屏 = [sa[0] + dx * t, sa[1] + dy * t];
      新 = 屏幕到模型(屏[0], 屏[1]);
    }
    if (!新) 新 = [a[0] + (b[0] - a[0]) * 0.5, a[1] + (b[1] - a[1]) * 0.5];
    链.splice(位 + 1, 0, 新);
    标几何脏(模型);
    设选中态(true, false);
    记历史(); 画(); 刷空态();
    return { 链, 位: 位 + 1 };
  }

  function 断边(边) {
    const 链 = 边.链, i = 边.位, 类 = 边.类;
    const 索引 = 模型[类].indexOf(链);
    if (索引 < 0) return;
    const 色 = (模型.级色 && 模型.级色[类] && 模型.级色[类][索引]) || null;
    if (边.闭合) {
      const 新链 = [];
      for (let k = 1; k <= 链.length; k++) 新链.push(链[(i + k) % 链.length]);
      模型.环.splice(索引, 1); 模型.级色 && 模型.级色.环.splice(索引, 1);
      模型.开线.push(新链); 模型.级色 && 模型.级色.开线.push(色);
    } else {
      const 左 = 链.slice(0, i + 1), 右 = 链.slice(i + 1);
      模型.开线.splice(索引, 1); 模型.级色 && 模型.级色.开线.splice(索引, 1);
      if (左.length >= 2) { 模型.开线.push(左); 模型.级色 && 模型.级色.开线.push(色); }
      if (右.length >= 2) { 模型.开线.push(右); 模型.级色 && 模型.级色.开线.push(色); }
    }
    标几何脏(模型);
    记历史(); 画(); 刷空态();
  }

  function 画绘制线() {
    if (工具 !== '绘制' || !模型) return;
    上.save();
    上.lineJoin = 'round'; 上.lineCap = 'round';
    if (绘制态 && 绘制态.链.length) {
      const 屏 = 加密链(绘制态.链, false).map(平面到屏幕).filter(Boolean);
      if (屏.length >= 2) {
        上.strokeStyle = 配色.强调;
        上.lineWidth = 2;
        上.beginPath(); 上.moveTo(屏[0][0], 屏[0][1]);
        for (let i = 1; i < 屏.length; i++) 上.lineTo(屏[i][0], 屏[i][1]);
        上.stroke();
      }
      const 末 = 平面到屏幕(绘制态.链[绘制态.链.length - 1]);
      if (末 && 绘指针) {
        上.strokeStyle = 配色.强调;
        上.lineWidth = 1.5;
        上.setLineDash([4, 3]);
        上.beginPath(); 上.moveTo(末[0], 末[1]); 上.lineTo(绘指针[0], 绘指针[1]); 上.stroke();
        上.setLineDash([]);
      }
    }
    上.restore();
  }


  /* ── 橡皮：圆圈扫过即删除点 / 线 / 面 ─────────────── */
  let 擦除半径 = 26;
  let 擦除指针 = null;
  let 擦按下 = false;   // 橡皮按住期间不执行待定重定心，等松手后再做
  let 擦待 = 0;         // 橡皮 pointermove 合并到下一帧，最多每帧擦一次
  let 擦需收紧 = false; // 拖动中先不收紧模型尺寸，松手后统一做一次
  // 橡皮经过的屏幕点。长帧期间 pointermove 会被合并；下一帧按这条路径插值擦，
  // 不能只擦最后一个指针位置，否则中间会漏掉一段。
  let 擦路径 = [];
  // 橡皮在一次按住拖动中，视图不变；把每个点的屏幕坐标缓存起来。删点只删对象，
  // 幸存点的屏幕位置不变，后续每次扫过鼠标不需要再把几万个点重新贴球面/投影。
  let 擦屏缓存 = new WeakMap();
  // 调试 API 连续擦同一层时复用缓存；若外部改了几何（版本变化）则下一调用重算。
  let 擦屏API模型 = null, 擦屏API版本 = -1;

  function 取擦屏投(模, 摆) {
    const 键 = [
      投影项.名, 视图.经度, 视图.纬度, 视图.倍率, 视图.转角 || 0,
      画布.width, 画布.height, dpr, 球四元数.join(','),
      摆.经度, 摆.纬度, 摆.角径, 摆.旋转, 摆.弯曲,
      模.元.宽, 模.元.高, 模.元.弯宽, 模.元.弯高,
    ].join('|');
    let 包 = 擦屏缓存.get(模);
    if (!包 || 包.键 !== 键) {
      包 = { 键, 投: 建批次屏投(模, 摆), 点屏: new WeakMap() };
      擦屏缓存.set(模, 包);
    }
    return (p) => {
      if (!p || typeof p !== 'object') return 包.投(p);
      if (包.点屏.has(p)) return 包.点屏.get(p);
      const s = 包.投(p);
      包.点屏.set(p, s);
      return s;
    };
  }

  function 排擦() {
    if (擦待) return;
    擦待 = requestAnimationFrame(() => {
      擦待 = 0;
      if (工具 === '擦除' && 擦按下 && 擦除指针) 擦一遍();
    });
  }

  function 清排擦(冲 = false) {
    if (!擦待) return;
    cancelAnimationFrame(擦待);
    擦待 = 0;
    if (冲 && 工具 === '擦除' && 擦按下 && 擦除指针) 擦一遍();
  }

  function 擦加路径点(x, y) {
    if (!isFinite(x) || !isFinite(y)) return;
    const 末 = 擦路径[擦路径.length - 1];
    if (末 && Math.hypot(x - 末[0], y - 末[1]) < 0.5) return;
    if (末) {
      const 距 = Math.hypot(x - 末[0], y - 末[1]);
      const 步 = Math.max(1, Math.ceil(距 / Math.max(3, 擦除半径 * 0.5)));
      for (let i = 1; i < 步; i++) {
        擦路径.push([末[0] + (x - 末[0]) * i / 步, 末[1] + (y - 末[1]) * i / 步]);
      }
    }
    擦路径.push([x, y]);
    if (擦路径.length > 512) 擦路径.splice(0, 擦路径.length - 512);
  }

  function 取擦中心们() {
    return 擦路径.length ? 擦路径 : (擦除指针 ? [擦除指针] : []);
  }

  function 画擦除圈() {
    if (工具 !== '擦除' || !擦除指针) return;
    上.save();
    上.strokeStyle = 配色.强调;
    上.lineWidth = 1.4;
    上.setLineDash([4, 3]);
    上.beginPath();
    上.arc(擦除指针[0], 擦除指针[1], 擦除半径, 0, Math.PI * 2);
    上.stroke();
    上.setLineDash([]);
    上.restore();
  }

  /* ── 测距工具：球面折线总长 ─────────────────────────── */
  let 测距窗位 = '';

  function 测距半径() {
    const 半径 = Number(全局设定.半径);
    return isFinite(半径) && 半径 > 0 ? 半径 : 0;
  }

  function 测距总千米() {
    let 度 = 0;
    for (let i = 1; i < 测距点们.length; i++) 度 += K.角距(测距点们[i - 1], 测距点们[i]);
    return 度 * Math.PI / 180 * 测距半径();
  }

  function 格式测距(千米) {
    if (!isFinite(千米) || 千米 < 0) return '—';
    if (千米 >= 1) return 千米.toFixed(2) + ' km';
    return Math.round(千米 * 1000) + ' m';
  }

  // 经纬 → 屏幕；地球仪上只认正面圆盘内的点
  function 测距屏幕点(经纬) {
    if (!Array.isArray(经纬)) return null;
    const 屏 = 投影(投(经纬));
    if (!屏 || !isFinite(屏[0]) || !isFinite(屏[1])) return null;
    if (投影项.球) {
      const [宽, 高] = 尺寸();
      if (Math.hypot(屏[0] - 宽 / 2, 屏[1] - 高 / 2) > 球基准() * 视图.倍率 + 0.6) return null;
    }
    return 屏;
  }

  function 定位测距浮窗(x, y) {
    if (!测距浮窗) return;
    const [宽, 高] = 尺寸();
    const 窗宽 = 测距浮窗.offsetWidth || 110;
    const 窗高 = 测距浮窗.offsetHeight || 28;
    let 左 = x + 14, 上边 = y - 窗高 - 12;
    if (左 + 窗宽 > 宽 - 6) 左 = x - 窗宽 - 14;
    if (上边 < 6) 上边 = y + 14;
    左 = Math.max(6, Math.min(宽 - 窗宽 - 6, 左));
    上边 = Math.max(6, Math.min(高 - 窗高 - 6, 上边));
    const 位 = 左.toFixed(1) + ',' + 上边.toFixed(1);
    if (位 === 测距窗位) return;
    测距窗位 = 位;
    测距浮窗.style.left = 左 + 'px';
    测距浮窗.style.top = 上边 + 'px';
  }

  function 画测距片(屏们) {
    if (!Array.isArray(屏们) || 屏们.length < 2) return;
    上.beginPath();
    上.moveTo(屏们[0][0], 屏们[0][1]);
    for (let i = 1; i < 屏们.length; i++) 上.lineTo(屏们[i][0], 屏们[i][1]);
    上.globalAlpha = 0.88;
    上.strokeStyle = 配色.纸;
    上.lineWidth = 4.5;
    上.stroke();
    上.globalAlpha = 1;
    上.strokeStyle = 配色.强调;
    上.lineWidth = 2;
    上.stroke();
  }

  function 画测距() {
    if (!测距浮窗 || !测距值) return;
    if (!测距点们.length) {
      测距浮窗.hidden = true;
      测距窗位 = '';
      return;
    }
    let 锚 = null;
    if (测距点们.length >= 2) {
      上.save();
      上.globalAlpha = 1;
      上.lineJoin = 'round';
      上.lineCap = 'round';
      const 半周 = Math.PI * 基准() * 视图.倍率;
      for (let i = 1; i < 测距点们.length; i++) {
        const a = 测距点们[i - 1], b = 测距点们[i];
        const 角 = K.角距(a, b);
        const 步 = Math.max(1, Math.min(512, Math.ceil(角 / 0.5)));
        let 片 = [];
        const 冲 = () => { if (片.length > 1) 画测距片(片); 片 = []; };
        for (let j = 0; j <= 步; j++) {
          const 经纬 = j === 0 ? a : j === 步 ? b : d3.geoInterpolate(a, b)(j / 步);
          const 屏 = 测距屏幕点(经纬);
          if (!屏) { 冲(); continue; }
          // 平板投影跨接缝时拆开，避免画一条横穿整张图的长弦
          if (!投影项.球 && 片.length && Math.abs(屏[0] - 片[片.length - 1][0]) > 半周) 冲();
          片.push(屏);
          锚 = 屏;
        }
        冲();
      }
      上.restore();
    }

    if (测距点们.length < 2) {
      测距浮窗.hidden = true;
      测距窗位 = '';
      return;
    }
    const 文 = 格式测距(测距总千米());
    if (测距值.textContent !== 文) 测距值.textContent = 文;
    测距浮窗.hidden = !锚;
    if (锚) 定位测距浮窗(锚[0], 锚[1]);
    else 测距窗位 = '';
  }

  function 加测距点(px, py) {
    if (投影项.球) {
      const [宽, 高] = 尺寸();
      if (Math.hypot(px - 宽 / 2, py - 高 / 2) > 球基准() * 视图.倍率 + 0.6) return;
    }
    const 经纬 = 反投([px, py]);
    if (!经纬 || !isFinite(经纬[0]) || !isFinite(经纬[1])) return;
    const 首点 = 测距点们.length === 0;
    测距点们.push([
      K.规范经度(经纬[0]),
      Math.max(-90, Math.min(90, 经纬[1])),
    ]);
    if (首点) 刷空态();
    画();
  }

  function 清测距() {
    const 有 = 测距点们.length > 0;
    测距点们 = [];
    测距窗位 = '';
    if (测距浮窗) 测距浮窗.hidden = true;
    if (有) { 刷空态(); 画(); }
  }

  /* ── 面工具套索：只选完整落在圈内的面 ───────────────── */
  // Douglas–Peucker：按 1px 容差删掉直线上的采样点，保留拐弯和凹口。
  // 旧实现每 N 个点抽一个，长套索会被切出直边，丢掉窄凹口。
  function 套索简化(点们, 容差) {
    const n = 点们.length;
    if (n <= 3) return 点们;
    const 保 = new Uint8Array(n);
    保[0] = 保[n - 1] = 1;
    const 栈 = [[0, n - 1]];
    while (栈.length) {
      const [i, j] = 栈.pop();
      if (j <= i + 1) continue;
      const a = 点们[i], b = 点们[j];
      let 最 = -1, 最距 = 容差;
      for (let k = i + 1; k < j; k++) {
        const 距 = 点到线段(点们[k][0], 点们[k][1], a[0], a[1], b[0], b[1]);
        if (距 > 最距) { 最距 = 距; 最 = k; }
      }
      if (最 >= 0) {
        保[最] = 1;
        栈.push([i, 最], [最, j]);
      }
    }
    const 出 = [];
    for (let i = 0; i < n; i++) if (保[i]) 出.push(点们[i]);
    return 出.length >= 3 ? 出 : 点们;
  }

  function 套索净路径(点们) {
    const 净 = [];
    for (const p of (点们 || [])) {
      if (!Array.isArray(p) || !isFinite(p[0]) || !isFinite(p[1])) continue;
      const 末 = 净[净.length - 1];
      if (!末 || Math.hypot(p[0] - 末[0], p[1] - 末[1]) >= 0.75) 净.push([p[0], p[1]]);
    }
    while (净.length > 1 && Math.hypot(净[0][0] - 净[净.length - 1][0], 净[0][1] - 净[净.length - 1][1]) < 1e-6) 净.pop();
    if (净.length < 3) return null;
    let 面积2 = 0;
    for (let i = 0; i < 净.length; i++) {
      const a = 净[i], b = 净[(i + 1) % 净.length];
      面积2 += a[0] * b[1] - b[0] * a[1];
    }
    if (Math.abs(面积2) / 2 < 4) return null;
    return 套索简化(净, 0.9);
  }

  function 套索点在内(x, y, 多) {
    return 在多边形内(x, y, 多);
  }

  const 套索凸缓存 = new WeakMap();
  function 套索是凸的(多) {
    const 旧 = 套索凸缓存.get(多);
    if (旧 !== undefined) return 旧;
    let 正 = false, 负 = false;
    for (let i = 0; i < 多.length; i++) {
      const a = 多[i], b = 多[(i + 1) % 多.length], c = 多[(i + 2) % 多.length];
      const 叉 = 套索叉(a, b, c);
      if (叉 > 1e-7) 正 = true;
      else if (叉 < -1e-7) 负 = true;
      if (正 && 负) break;
    }
    const 值 = !(正 && 负);
    套索凸缓存.set(多, 值);
    return 值;
  }

  function 套索叉(a, b, c) {
    return (b[0] - a[0]) * (c[1] - a[1]) - (b[1] - a[1]) * (c[0] - a[0]);
  }

  function 套索点在段上(p, a, b) {
    return Math.abs(套索叉(a, b, p)) <= 1e-7
      && p[0] >= Math.min(a[0], b[0]) - 1e-7 && p[0] <= Math.max(a[0], b[0]) + 1e-7
      && p[1] >= Math.min(a[1], b[1]) - 1e-7 && p[1] <= Math.max(a[1], b[1]) + 1e-7;
  }

  function 套索段相交(a, b, c, d) {
    const d1 = 套索叉(c, d, a), d2 = 套索叉(c, d, b);
    const d3 = 套索叉(a, b, c), d4 = 套索叉(a, b, d);
    if (((d1 > 0 && d2 < 0) || (d1 < 0 && d2 > 0))
      && ((d3 > 0 && d4 < 0) || (d3 < 0 && d4 > 0))) return true;
    if (套索点在段上(a, c, d) || 套索点在段上(b, c, d)
      || 套索点在段上(c, a, b) || 套索点在段上(d, a, b)) return true;
    return false;
  }

  function 套索折线全在内(屏, 多, 闭合) {
    if (!Array.isArray(屏) || 屏.length < 2) return false;
    for (const p of 屏) if (!套索点在内(p[0], p[1], 多)) return false;
    // 凸套索里顶点全在内，连接顶点的边也一定在内，不必逐边求交。
    if (套索是凸的(多)) return true;
    // 凹形的套索可能从两条边之间切进来；折线的边不能和套索边相交。
    // 面环要检查最后一条闭合边；开线只检查相邻点之间的边。
    const 边数 = 闭合 ? 屏.length : 屏.length - 1;
    for (let i = 0; i < 边数; i++) {
      const a = 屏[i], b = 屏[(i + 1) % 屏.length];
      for (let j = 0; j < 多.length; j++) {
        const c = 多[j], d = 多[(j + 1) % 多.length];
        if (套索段相交(a, b, c, d)) return false;
      }
    }
    return true;
  }

  function 套索屏全在内(屏, 多) {
    return 套索折线全在内(屏, 多, true);
  }

  function 面罩环键(环) {
    const 点们 = new Set();
    for (const p of 环 || []) {
      if (!Array.isArray(p)) continue;
      点们.add(Math.round(p[0] * 1e7) + ',' + Math.round(p[1] * 1e7));
    }
    return 点们.size + ':' + [...点们].sort().join(';');
  }

  function 面罩键(罩) {
    return String(罩.层id) + '|' + 面罩环键(罩.环)
      + '|' + (罩.洞 || []).map(面罩环键).join('|');
  }

  // 套索只按“整条命令”去重还不够：同一块面可能同时存在于轮廓层和已生成的面层，
  // 模型坐标完全不同，但屏幕上是同一块。这里用屏幕折线做去重键，保留最上层的一份。
  function 屏点签(p) {
    return Math.round(p[0] * 100) / 100 + ',' + Math.round(p[1] * 100) / 100;
  }
  function 屏片签(片) {
    if (!Array.isArray(片) || 片.length < 2) return '';
    const 正 = 片.map(屏点签).join(';');
    const 反 = 片.slice().reverse().map(屏点签).join(';');
    return 正 < 反 ? 正 : 反;
  }
  function 线屏签(片们) {
    return (片们 || []).map(屏片签).sort().join('|');
  }

  // 面的两层可能来自不同摆位/不同采样密度：屏幕形状几乎相同，但点数、起止点都不同，
  // 不能按精确点串比较。用「屏幕包围盒 + 面积 + 8×8 内点栅格」做近似几何签名，
  // 既能把同一块面合并，又能区分轮廓相近但内部形状不同的面。
  function 面屏签(片们) {
    const 片集 = (片们 || []).filter((片) => Array.isArray(片) && 片.length >= 3);
    if (!片集.length) return '';
    let x0 = Infinity, y0 = Infinity, x1 = -Infinity, y1 = -Infinity;
    let 面积 = 0;
    for (const 片 of 片集) {
      面积 += 环面积(片);
      for (const p of 片) {
        if (p[0] < x0) x0 = p[0];
        if (p[0] > x1) x1 = p[0];
        if (p[1] < y0) y0 = p[1];
        if (p[1] > y1) y1 = p[1];
      }
    }
    if (!isFinite(x0) || !isFinite(y0) || x1 <= x0 || y1 <= y0) {
      return 片集.map(屏片签).join('|');
    }
    const 宽 = x1 - x0, 高 = y1 - y0;
    const 位 = [];
    for (let gy = 0; gy < 8; gy++) {
      for (let gx = 0; gx < 8; gx++) {
        const p = [x0 + 宽 * (gx + 0.5) / 8, y0 + 高 * (gy + 0.5) / 8];
        let 内 = false;
        for (const 片 of 片集) if (点在环内(p, 片)) 内 = !内;
        位.push(内 ? '1' : '0');
      }
    }
    return [Math.round(x0), Math.round(y0), Math.round(x1), Math.round(y1), Math.round(面积), 位.join('')].join('|');
  }
  function 当前屏签视() {
    const [宽, 高] = 尺寸();
    return [
      投影项.名, 视图.经度, 视图.纬度, 视图.倍率, 视图.转角 || 0,
      宽, 高, dpr, 球四元数.join(','),
    ].join('|');
  }

  // 把已经存在的遮罩（点击选面生成的）也投影成屏幕片，供套索加选去重。
  // 点击遮罩没有现成的片们，必须在当前投影下临时算一次；只算一次并写回 屏键。
  function 取面罩屏片(层, 罩) {
    if (!层 || !层.模型 || !罩 || !Array.isArray(罩.环)) return null;
    const 旧模型 = 模型, 旧参数 = 参数;
    try {
      模型 = 层.模型; 参数 = 层.摆位;
      const 洞们 = 罩.洞 || [];
      let 片们 = null, 试过球 = false;
      if (!投影项.球 && 组需要球面(层, 罩.环, 洞们)) {
        试过球 = true;
        片们 = 取球面屏幕片(层, 罩.环, 洞们);
      }
      if (!片们) {
        const 屏们 = [];
        let 缺 = false;
        for (const 环 of [罩.环, ...洞们]) {
          const 屏 = 整环屏(环, 经纬到屏幕);
          if (!屏) { 缺 = true; break; }
          屏们.push(屏);
        }
        if (!缺) 片们 = 屏们;
      }
      if (!片们 && !试过球 && !投影项.球) 片们 = 取球面屏幕片(层, 罩.环, 洞们);
      return 片们;
    } finally {
      模型 = 旧模型; 参数 = 旧参数;
    }
  }

  function 面罩屏签(罩) {
    const 层 = 图层表.find((l) => l.id === 罩.层id);
    const 片们 = 取面罩屏片(层, 罩);
    return 片们 ? 面屏签(片们) : '';
  }

  function 取线罩屏片(层, 链) {
    if (!层 || !层.模型 || !Array.isArray(链) || 链.length < 2) return null;
    const 旧模型 = 模型, 旧参数 = 参数;
    try {
      模型 = 层.模型; 参数 = 层.摆位;
      const 是环 = 层.模型.环.includes(链);
      const 屏 = [];
      for (const p of 加密链(链, 是环)) {
        const s = 平面到屏幕(p);
        if (!s) return null;
        屏.push(s);
      }
      if (屏.length < 2) return null;
      if (是环 && 屏.length > 2) 屏.push(屏[0]);
      return 拆接缝(屏);
    } finally {
      模型 = 旧模型; 参数 = 旧参数;
    }
  }

  function 线罩屏签(罩) {
    const 层 = 图层表.find((l) => l.id === 罩.层id);
    const 片们 = 取线罩屏片(层, 罩.链);
    return 片们 ? 线屏签(片们) : '';
  }

  // 套索候选与点击选面共用来源：已生成的面层（层.面）走 面组，和 找面层() 一致；
  // 其他层走 找面.js 的闭合区域，和 找面() 一致。不能因为 面组 非空就把
  // 普通线层当成面层，否则 面组 没登记的闭合环点击能选中、套索却看不到。
  // 返回的每一项已经是 面遮罩 结构，可直接并入 面遮罩们。
  function 套索找面(多) {
    if (!Array.isArray(多) || 多.length < 3) return [];
    const 命中 = [];
    let 索左 = Infinity, 索上 = Infinity, 索右 = -Infinity, 索下 = -Infinity;
    for (const p of 多) {
      if (p[0] < 索左) 索左 = p[0];
      if (p[1] < 索上) 索上 = p[1];
      if (p[0] > 索右) 索右 = p[0];
      if (p[1] > 索下) 索下 = p[1];
    }
    const 旧模型 = 模型, 旧参数 = 参数;
    const 有键 = new Set();
    const 屏键表 = new Map();
    try {
      for (let 层序 = 0; 层序 < 图层表.length; 层序++) {
        const 层 = 图层表[层序];
        if (!层 || !层.模型 || !层.可见 || Number(层.透明) <= 0.001) continue;
        if (是图模型(层.模型)) continue;
        const 模 = 层.模型;
        if (!是面图层(层) && !(模.环.length || 模.开线.length)) continue;
        if (!投影项.球) {
          const 层框 = 层屏幕框(层);
          if (!层框) continue;
          // 平面投影：整层包围盒和套索包围盒不相交，里面不可能有完整面
          if (层框[2] < 索左 || 层框[0] > 索右 || 层框[3] < 索上 || 层框[1] > 索下) continue;
        }
        const 面源 = [];
        if (层.面) {
          for (const g of 取面组(模)) {
            const 外 = 模.环[g.外];
            if (!Array.isArray(外) || 外.length < 3) continue;
            const 洞们 = [];
            let 好 = true;
            for (const hi of (g.洞 || [])) {
              const 洞 = 模.环[hi];
              if (!Array.isArray(洞) || 洞.length < 3) { 好 = false; break; }
              洞们.push(洞);
            }
            if (好) 面源.push({ 环: 外, 洞: 洞们 });
          }
        } else if (window.找面模块) {
          // 普通线层：和面工具单击一样，用 找面.js 找闭合区域；
          // 选的是区域（面），不是线对象本身。
          const 图 = window.找面模块.取图(模);
          for (const f of window.找面模块.面们(图)) {
            if (f && Array.isArray(f.环) && f.环.length >= 3) {
              面源.push({ 环: f.环, 洞: f.洞 || [] });
            }
          }
        }
        if (!面源.length) continue;
        模型 = 模; 参数 = 层.摆位;
        for (const 面 of 面源) {
          const 洞们 = 面.洞 || [];
          let 片们 = null;
          let 试过球 = false;
          if (!投影项.球 && 组需要球面(层, 面.环, 洞们)) {
            试过球 = true;
            片们 = 取球面屏幕片(层, 面.环, 洞们);
          }
          if (!片们) {
            // 先用原始外环的屏幕包围盒预筛：完整在套索里的面，
            // 包围盒也一定完整落在套索包围盒里。
            let x0 = Infinity, y0 = Infinity, x1 = -Infinity, y1 = -Infinity;
            let 缺 = false;
            for (const p of 面.环) {
              const s = 平面到屏幕(p);
              if (!s) { 缺 = true; break; }
              if (s[0] < x0) x0 = s[0];
              if (s[1] < y0) y0 = s[1];
              if (s[0] > x1) x1 = s[0];
              if (s[1] > y1) y1 = s[1];
            }
            if (!缺 && !(x0 < 索左 || x1 > 索右 || y0 < 索上 || y1 > 索下)) {
              const 外屏 = 整环屏(面.环, 经纬到屏幕);
              if (外屏) {
                const 屏们 = [外屏];
                let 好 = true;
                for (const 洞 of 洞们) {
                  const 屏 = 整环屏(洞, 经纬到屏幕);
                  if (!屏) { 好 = false; break; }
                  屏们.push(屏);
                }
                if (好) 片们 = 屏们;
              }
            }
          }
          // 接缝/极点或稀疏点导致快速路径失败时，用球面裁剪片兜底。
          if (!片们 && !试过球 && !投影项.球) 片们 = 取球面屏幕片(层, 面.环, 洞们);
          if (!片们 || !片们.every((片) => 套索屏全在内(片, 多))) continue;
          const 罩 = {
            层id: 层.id,
            环: 面.环.map((p) => [p[0], p[1]]),
            洞: 洞们.map((洞) => 洞.map((p) => [p[0], p[1]])),
          };
          罩.键 = 面罩键(罩);
          if (有键.has(罩.键)) continue;
          const 屏键 = 面屏签(片们);
          罩.屏键 = 屏键;
          罩.屏视 = 当前屏签视();
          if (屏键) {
            const 旧 = 屏键表.get(屏键);
            if (旧) {
              // 同一块屏幕面在上层再出现一次：换成上层对象，避免两层遮罩。
              if (层序 > 旧.层序) {
                命中[旧.位] = 罩;
                旧.层序 = 层序;
              }
              continue;
            }
          }
          有键.add(罩.键);
          命中.push(罩);
          if (屏键) 屏键表.set(屏键, { 位: 命中.length - 1, 层序 });
        }
      }
    } finally {
      模型 = 旧模型; 参数 = 旧参数;
    }
    return 命中;
  }

  // 线套索：只有整条链（环或开线）完整落在套索里才选中。
  // 与面套索共用套索几何和虚线覆盖层，但判断对象是屏幕上的折线。
  function 套索找线(多) {
    if (!Array.isArray(多) || 多.length < 3) return [];
    let 索左 = Infinity, 索上 = Infinity, 索右 = -Infinity, 索下 = -Infinity;
    for (const p of 多) {
      if (p[0] < 索左) 索左 = p[0];
      if (p[1] < 索上) 索上 = p[1];
      if (p[0] > 索右) 索右 = p[0];
      if (p[1] > 索下) 索下 = p[1];
    }
    const 命中 = [];
    const 旧模型 = 模型, 旧参数 = 参数;
    const 屏键表 = new Map();
    try {
      for (let 层序 = 0; 层序 < 图层表.length; 层序++) {
        const 层 = 图层表[层序];
        if (!层 || !层.模型 || !层.可见 || Number(层.透明) <= 0.001) continue;
        if (是图模型(层.模型)) continue;
        const 模 = 层.模型;
        if (!模.环.length && !模.开线.length) continue;
        const 层框 = 层屏幕框(层);
        if (!层框) continue;
        if (层框[2] < 索左 - 1 || 层框[0] > 索右 + 1
          || 层框[3] < 索上 - 1 || 层框[1] > 索下 + 1) continue;
        模型 = 模; 参数 = 层.摆位;
        const 扫 = (链, 闭合) => {
          if (!Array.isArray(链) || 链.length < 2) return;
          const 屏 = [];
          for (const p of 加密链(链, 闭合)) {
            const s = 平面到屏幕(p);
            if (!s) return;       // 有背面的点：不是“完整套到”
            屏.push(s);
          }
          if (屏.length < 2) return;
          // 环补上首点，拆接缝后若只有一片，最后一条闭合边仍要检查。
          if (闭合 && 屏.length > 2) 屏.push(屏[0]);
          const 片们 = 拆接缝(屏);
          if (!片们.length) return;
          const 闭合片 = 闭合 && 片们.length === 1;
          for (const 片 of 片们) {
            if (!套索折线全在内(片, 多, 闭合片)) return;
          }
          const 罩 = { 层id: 层.id, 链 };
          const 屏键 = 线屏签(片们);
          罩.屏键 = 屏键;
          if (屏键) {
            const 旧 = 屏键表.get(屏键);
            if (旧) {
              if (层序 > 旧.层序) {
                命中[旧.位] = 罩;
                旧.层序 = 层序;
              }
              return;
            }
          }
          命中.push(罩);
          if (屏键) 屏键表.set(屏键, { 位: 命中.length - 1, 层序 });
        };
        for (const 链 of 模.环) 扫(链, true);
        for (const 链 of 模.开线) 扫(链, false);
      }
    } finally {
      模型 = 旧模型; 参数 = 旧参数;
    }
    return 命中;
  }

  // 线套索结果直接并入临时线遮罩；之后可右键改色生成新线层，线本身不再拖动移动。
  function 提交线套索(点们, 加选) {
    const 多 = 套索净路径(点们);
    const 新 = 多 ? 套索找线(多) : [];
    if (!加选) 线遮罩们 = 新;
    else {
      // 点击选线和 Ctrl 套索共用数组；点击遮罩没有屏幕键时先补算，按屏幕几何去重。
      const 屏视 = 当前屏签视();
      const 原线数 = 线遮罩们.length;
      const 有屏 = new Set();
      const 保留 = [];
      for (const 罩 of 线遮罩们) {
        if (!罩.屏键 || 罩.屏视 !== 屏视) {
          罩.屏键 = 线罩屏签(罩);
          罩.屏视 = 屏视;
        }
        if (罩.屏键 && 有屏.has(罩.屏键)) continue;
        if (罩.屏键) 有屏.add(罩.屏键);
        保留.push(罩);
      }
      线遮罩们 = 保留;
      for (const 罩 of 新) {
        if (线遮罩们.some((x) => x.层id === 罩.层id && x.链 === 罩.链)) continue;
        if (罩.屏键 && 有屏.has(罩.屏键)) continue;
        线遮罩们.push(罩);
        if (罩.屏键) 有屏.add(罩.屏键);
      }
      // 只压缩了点击遮罩、没有加入新线时，也要让覆盖层重画。
      if (线遮罩们.length !== 原线数) 画();
    }
    // 多层同时选中时把当前层交给最上面的一条，后续切工具/顶栏参数有明确归属。
    // 屏幕去重可能替换掉中间项，不能再用数组末项猜最上层，直接按图层顺序找。
    let 顶层 = null, 顶层序 = -1;
    for (const 罩 of 线遮罩们) {
      const 序 = 图层表.findIndex((l) => l.id === 罩.层id);
      if (序 > 顶层序) { 顶层序 = 序; 顶层 = 罩; }
    }
    if (顶层) {
      const 层 = 图层表[顶层序];
      if (层 && (!选中层 || 选中层.id !== 层.id)) 设当前层(层.id, false, false);
    }
    画(); 刷诊断();
    return 新.length;
  }

  function 提交面套索(点们, 加选) {
    const 多 = 套索净路径(点们);
    const 新 = 多 ? 套索找面(多) : [];
    if (!加选) {
      面遮罩们 = 新;
      面遮罩版本++;
      画(); 刷诊断();
      return;
    }
    // 已有遮罩可能来自点击选择，没有屏幕键；先补齐，再和套索结果按屏幕几何去重。
    // 顺便压缩历史上已经重复加入的同一屏幕面，面积不会再重复累计。
    const 原面数 = 面遮罩们.length;
    const 屏视 = 当前屏签视();
    const 有屏 = new Set();
    const 保留 = [];
    for (const 罩 of 面遮罩们) {
      if (!罩.屏键 || 罩.屏视 !== 屏视) {
        罩.屏键 = 面罩屏签(罩);
        罩.屏视 = 屏视;
      }
      if (罩.屏键 && 有屏.has(罩.屏键)) continue;
      if (罩.屏键) 有屏.add(罩.屏键);
      保留.push(罩);
    }
    面遮罩们 = 保留;
    const 有 = new Set(面遮罩们.map(面罩键));
    let 改 = 面遮罩们.length !== 原面数;
    for (const 罩 of 新) {
      const 键 = 面罩键(罩);
      if (有.has(键)) continue;
      if (罩.屏键 && 有屏.has(罩.屏键)) continue;
      面遮罩们.push(罩);
      有.add(键);
      if (罩.屏键) 有屏.add(罩.屏键);
      改 = true;
    }
    if (改) {
      面遮罩版本++;
      画(); 刷诊断();
    }
  }

  // 套索轨迹只在拖动时增量补线：不再每帧清空整张覆盖画布重画全部路径。
  // 旧画法随路径变长逐渐变贵，长套索会在中途出现一次明显掉帧。
  function 清套索覆盖() {
    if (套索待画) {
      cancelAnimationFrame(套索待画);
      套索待画 = 0;
    }
    套索已画 = 0;
    套索画长 = 0;
    if (!套索画布 || !套索上) return;
    套索上.setTransform(1, 0, 0, 1, 0, 0);
    套索上.clearRect(0, 0, 套索画布.width, 套索画布.height);
    套索上.setTransform(dpr, 0, 0, dpr, 0, 0);
  }

  function 排画套索() {
    if (套索待画) return;
    套索待画 = requestAnimationFrame(() => {
      套索待画 = 0;
      补画套索();
    });
  }

  function 补画套索() {
    if (!套索画布 || !套索上) return;
    const 拖 = 面拖拽 || 线套索;
    if (!拖 || !拖.拖动) return;
    const 点们 = 拖.点们;
    if (点们.length < 2) return;
    let 起 = Math.min(套索已画, 点们.length);
    if (起 < 1) 起 = 1;
    if (起 >= 点们.length) return;
    套索上.save();
    套索上.setTransform(dpr, 0, 0, dpr, 0, 0);
    套索上.globalAlpha = 1;
    套索上.globalCompositeOperation = 'source-over';
    套索上.filter = 'none';
    套索上.lineJoin = 'round';
    套索上.lineCap = 'round';
    const 遮罩色 = 取当前遮罩色();
    套索上.strokeStyle = 遮罩色;
    套索上.lineWidth = 1.6;
    套索上.setLineDash([6, 4]);
    套索上.lineDashOffset = -(套索画长 % 10);
    let 新长 = 0;
    套索上.beginPath();
    套索上.moveTo(点们[起 - 1][0], 点们[起 - 1][1]);
    for (let i = 起; i < 点们.length; i++) {
      新长 += Math.hypot(点们[i][0] - 点们[i - 1][0], 点们[i][1] - 点们[i - 1][1]);
      套索上.lineTo(点们[i][0], 点们[i][1]);
    }
    套索上.stroke();
    套索上.setLineDash([]);
    套索上.lineDashOffset = 0;
    套索上.restore();
    套索画长 += 新长;
    套索已画 = 点们.length;
  }

  // 在 o 数组里按边的位置把一条链拆开（环则转成开线）
  function 擦断(类, i, 边) {
    const 表 = 模型[类];
    const 链 = 表[i];
    const 色表 = 模型.级色 && 模型.级色[类];
    const 色 = 色表 ? 色表[i] : null;
    if (类 === '环') {
      const 新 = [];
      for (let k = 1; k <= 链.length; k++) 新.push(链[(边 + k) % 链.length]);
      表.splice(i, 1); 色表 && 色表.splice(i, 1);
      模型.开线.push(新); 模型.级色 && 模型.级色.开线.push(色);
    } else {
      const 左 = 链.slice(0, 边 + 1), 右 = 链.slice(边 + 1);
      表.splice(i, 1); 色表 && 色表.splice(i, 1);
      for (const 段 of [左, 右]) {
        if (段.length >= 2) { 模型.开线.push(段); 模型.级色 && 模型.级色.开线.push(色); }
        else for (const q of 段) 模型.注记.push([q[0], q[1]]);
      }
    }
  }

  // 橡皮可能只留下原图的一角：把「图层尺寸」收紧到剩余几何的包围盒，
  // 同时按高度比例改 角径，保证屏幕上的位置和大小不变。
  // 已经弯曲的层把原框记在 弯宽/弯高 里，弯曲继续按原框算，避免弧线突然变形。
  function 收紧模型尺寸() {
    if (!模型 || 是图模型(模型)) return false;
    const 盒 = 模型框(模型);
    if (!盒) return false;
    const [x0, y0, x1, y1] = 盒;
    const 宽 = x1 - x0, 高 = y1 - y0;
    if (!(宽 > 1e-9) || !(高 > 1e-9)) return false;
    const 旧宽 = Number(模型.元.宽), 旧高 = Number(模型.元.高);
    if (!(旧宽 > 1e-9) || !(旧高 > 1e-9)) return false;
    if (Math.abs(宽 - 旧宽) < 1e-9 && Math.abs(高 - 旧高) < 1e-9) return false;
    const 旧角径 = Number(参数.角径);
    if (!(旧角径 > 0)) return false;
    const 弯曲 = Number(参数.弯曲);
    if (Math.abs(弯曲) < 1e-6) {
      模型.元.弯宽 = 宽; 模型.元.弯高 = 高;
    } else {
      if (!(Number(模型.元.弯宽) > 0)) 模型.元.弯宽 = 旧宽;
      if (!(Number(模型.元.弯高) > 0)) 模型.元.弯高 = 旧高;
    }
    参数.角径 = Math.max(0.02, 旧角径 * 高 / 旧高);
    角径框.value = Number(参数.角径.toFixed(2));
    模型.元.宽 = 宽;
    模型.元.高 = 高;
    return true;
  }

  function 擦一遍() {
    if (!模型 || !擦除指针) return;
    const t擦遍 = performance.now();
    const 中心们 = 取擦中心们();
    if (!中心们.length) return;
    const r = 擦除半径;
    // 这一帧的所有中心一起算；长帧错过的指针位置由 擦加路径点 补齐。
    let 左 = Infinity, 上边 = Infinity, 右 = -Infinity, 下边 = -Infinity;
    for (const c of 中心们) {
      if (c[0] - r < 左) 左 = c[0] - r;
      if (c[1] - r < 上边) 上边 = c[1] - r;
      if (c[0] + r > 右) 右 = c[0] + r;
      if (c[1] + r > 下边) 下边 = c[1] + r;
    }
    let 改 = false;
    // 一次拖动内每个点的屏幕坐标只算一次；后续每次擦除只做距离比较和压实。
    // 旧实现每帧把整层所有点重新 弯点→贴球面→投影，几十万点的层会直接卡死。
    const 擦屏 = 取擦屏投(模型, 参数);
    const 屏距 = (s) => {
      if (!s) return 1e9;
      let 最 = 1e9;
      for (const c of 中心们) {
        const d = Math.hypot(s[0] - c[0], s[1] - c[1]);
        if (d < 最) 最 = d;
      }
      return 最;
    };
    const 边距 = (a, b) => {
      let 最 = 1e9;
      for (const c of 中心们) {
        const d = 到线段(c[0], c[1], a, b);
        if (d < 最) 最 = d;
      }
      return 最;
    };
    // 用工作队列处理本条路径经过的所有链。`擦断` 会把一条线拆成两段；
    // 旧实现新拆出的段要等下一次 pointermove 才处理，长帧或一次跳跃就会漏擦。
    const 队列 = [];
    for (const 类 of ['环', '开线']) for (const 链 of 模型[类]) 队列.push({ 类, 链 });
    while (队列.length) {
      const { 类, 链 } = 队列.pop();
      const 表 = 模型[类];
      const i = 表.indexOf(链);
      if (i < 0) continue;
      const 色表 = 模型.级色 && 模型.级色[类];
      const 屏 = new Array(链.length);
      for (let k = 0; k < 链.length; k++) 屏[k] = 擦屏(链[k]);
      // 一次压实代替逐点 splice：几十万点的链上每删一个点都搬一次数组，
      // 会把一次擦除放大到几十秒。写指针保持原数组引用不变。
      let 写 = 0;
      for (let k = 0; k < 链.length; k++) {
        if (屏距(屏[k]) <= r) { 改 = true; continue; }
        链[写] = 链[k];
        屏[写] = 屏[k];
        写++;
      }
      if (写 < 链.length) 链.length = 写;
      屏.length = 写;
      if (链.length < 2) {
        for (const q of 链) 模型.注记.push([q[0], q[1]]);
        表.splice(i, 1); 色表 && 色表.splice(i, 1); 改 = true; continue;
      }
      let 边 = -1;
      for (let k = 0; k < 链.length - 1; k++) {
        const a = 屏[k], b = 屏[k + 1];
        if (a && b && 边距(a, b) <= r) { 边 = k; break; }
      }
      if (类 === '环' && 链.length > 2) {
        const a = 屏[链.length - 1], b = 屏[0];
        if (a && b && 边距(a, b) <= r && 边 < 0) 边 = 链.length - 1;
      }
      if (边 >= 0) {
        const 环长前 = 模型.环.length, 线长前 = 模型.开线.length;
        擦断(类, i, 边);
        改 = true;
        // 环断开会变成开线；开线断开会在尾部追加左右两段。
        const 新线起 = 类 === '环' ? 线长前 : Math.max(0, 线长前 - 1);
        for (let j = 新线起; j < 模型.开线.length; j++) 队列.push({ 类: '开线', 链: 模型.开线[j] });
        for (let j = 环长前; j < 模型.环.length; j++) 队列.push({ 类: '环', 链: 模型.环[j] });
      }
    }
    for (let k = 模型.注记.length - 1; k >= 0; k--) {
      const s = 擦屏(模型.注记[k]);
      if (屏距(s) <= r) { 模型.注记.splice(k, 1); 改 = true; }
    }
    const 地名们 = 模型.地名 || [];
    for (let k = 地名们.length - 1; k >= 0; k--) {
      const 地 = 地名们[k];
      const s = 地 && Array.isArray(地.点) ? 擦屏(地.点) : null;
      if (屏距(s) <= r) { 地名们.splice(k, 1); 改 = true; }
    }
    // 面层：换到它自己的摆位做命中
    const 旧模型 = 模型, 旧参数 = 参数;
    let 删了面 = false;
    for (const 层 of 图层表.slice()) {
      // 隐藏面层看不见，不应被橡皮误删；同时先用整层屏幕框挡掉远处面层，
      // 否则每帧都会把几百个面层的所有环点重新投影一遍。
      if (!层.面 || !层.模型 || !层.可见) continue;
      const 层框 = 层屏幕框(层);
      if (层框 && (层框[2] < 左 - 24 || 层框[0] > 右 + 24
        || 层框[3] < 上边 - 24 || 层框[1] > 下边 + 24)) continue;
      模型 = 层.模型; 参数 = 层.摆位;
      const 层擦屏 = 取擦屏投(层.模型, 层.摆位);
      let 命中 = false;
      for (const 环 of 层.模型.环) {
        for (const p of 环) {
          const s = 层擦屏(p);
          let 内 = false;
          for (const c of 中心们) {
            if (s && Math.hypot(s[0] - c[0], s[1] - c[1]) <= r) { 内 = true; break; }
          }
          if (内) { 命中 = true; break; }
        }
        if (命中) break;
      }
      if (!命中) {
        for (const c of 中心们) {
          const m = 屏幕到模型(c[0], c[1]);
          if (!m) continue;
          if (Array.isArray(层.模型.面组) && 层.模型.面组.length) 命中 = 面组命中(层.模型, m);
          else for (const 环 of 层.模型.环) if (点在环内(m, 环)) { 命中 = true; break; }
          if (命中) break;
        }
      }
      模型 = 旧模型; 参数 = 旧参数;
      if (命中) {
        const i2 = 图层表.indexOf(层);
        if (i2 >= 0) { 清层GPU(层.id); 图层表.splice(i2, 1); 改 = true; 删了面 = true; }
      }
    }
    if (删了面) {
      if (选中层 && !图层表.includes(选中层)) 设当前层(图层表.length ? 图层表[图层表.length - 1].id : null);
      else 清命中缓存();
      清理失效引用();
    }
    // 拖动中先不收紧尺寸：收紧会改模型元数据/角径，屏幕坐标缓存和整层线缓存
    // 都会随之失效；松手后统一收紧一次即可，位置仍按原算法保持。
    if (擦按下) {
      if (改) 擦需收紧 = true;
    } else if (收紧模型尺寸()) 改 = true;
    if (改) {
      标几何脏(模型);
      请求重定心(选中层);
      // 真实拖擦：历史已在 pointerdown 压过，这里只把 300ms 持久化往后推，
      // 避免大图层在拖动中途又做一次 快照+IndexedDB 写入。
      if (擦按下) 保存();
      else 记历史合并('擦除');
    }
    画();
    if (改) { 刷空态(); 刷诊断(); }
    // 保留最后一个中心，下一次 pointermove 才知道应该从哪里补插值；
    // 整条已处理的路径不保留，避免重复扫描和无限增长。
    擦路径 = 擦路径.length ? [擦路径[擦路径.length - 1].slice()] : [];
    擦遍时 = performance.now() - t擦遍;
  }



  // 面名补最小空缺：删除「面 2」后新建仍应得到「面 2」，不受全局 层号 只增不减影响。
  function 下一个面名() {
    const 用 = new Set();
    for (const 层 of 图层表) {
      const m = /^面\s*(\d+)$/.exec(String(层.名 || ''));
      if (m) 用.add(Number(m[1]));
    }
    let n = 1;
    while (用.has(n)) n++;
    return '面 ' + n;
  }

  function 下一个线名() {
    const 用 = new Set();
    for (const 层 of 图层表) {
      const m = /^线\s*(\d+)$/.exec(String(层.名 || ''));
      if (m) 用.add(Number(m[1]));
    }
    let n = 1;
    while (用.has(n)) n++;
    return '线 ' + n;
  }

  // 多边形（含洞）的面积质心；返回模型坐标，供面中心地名点使用。
  function 环面积质心(环) {
    if (!Array.isArray(环) || 环.length < 3) return null;
    let 双面积 = 0, cx = 0, cy = 0;
    for (let i = 0; i < 环.length; i++) {
      const a = 环[i], b = 环[(i + 1) % 环.length];
      if (!a || !b) continue;
      const cross = a[0] * b[1] - b[0] * a[1];
      双面积 += cross;
      cx += (a[0] + b[0]) * cross;
      cy += (a[1] + b[1]) * cross;
    }
    if (Math.abs(双面积) < 1e-12) return null;
    const 面积 = 双面积 * 0.5;
    return { 面积: Math.abs(面积), x: cx / (6 * 面积), y: cy / (6 * 面积) };
  }

  // 面层的几何中心：外环按面积加权，洞从外环里扣掉；多个不连续面也一样。
  function 面几何中心(层) {
    if (!层 || !层.模型) return null;
    const 模 = 层.模型;
    const 组们 = (Array.isArray(模.面组) && 模.面组.length)
      ? 模.面组
      : 模.环.map((_, i) => ({ 外: i, 洞: [] }));
    let 总积 = 0, 总X = 0, 总Y = 0;
    let 备X = 0, 备Y = 0, 备N = 0;
    for (const 组 of 组们) {
      const 外 = 模.环[组.外];
      const 外心 = 环面积质心(外);
      if (!外心) continue;
      for (const p of 外) { 备X += Number(p[0]) || 0; 备Y += Number(p[1]) || 0; 备N++; }
      let 积 = 外心.面积, X = 外心.x * 外心.面积, Y = 外心.y * 外心.面积;
      for (const i of 组.洞 || []) {
        const 洞心 = 环面积质心(模.环[i]);
        if (!洞心) continue;
        积 -= 洞心.面积;
        X -= 洞心.x * 洞心.面积;
        Y -= 洞心.y * 洞心.面积;
      }
      if (积 > 1e-12) { 总积 += 积; 总X += X; 总Y += Y; }
    }
    let 心 = null;
    if (总积 > 1e-12) 心 = [总X / 总积, 总Y / 总积];
    else if (备N) 心 = [备X / 备N, 备Y / 备N];
    if (!心) return null;
    return 层到经纬(层, 心);
  }

  // 线层：没有面填充、至少有一条环或开线。线工具和线地名逻辑都以它为准。
  function 是线模型层(层) {
    return !!(层 && 层.模型 && !层.面 && !是图模型(层.模型)
      && (层.模型.环.length || 层.模型.开线.length));
  }

  // 取最长链的中点作为线上的代表点；必须落在线上，不能直接套用面的面积质心。
  function 线代表点(层) {
    if (!层 || !层.模型) return null;
    let 链 = null, 总长 = -1;
    for (const c of 层.模型.环.concat(层.模型.开线)) {
      if (!Array.isArray(c) || c.length < 2) continue;
      let 长 = 0;
      for (let i = 1; i < c.length; i++) 长 += Math.hypot(c[i][0] - c[i - 1][0], c[i][1] - c[i - 1][1]);
      if (长 > 总长) { 总长 = 长; 链 = c; }
    }
    if (!链) return null;
    if (!(总长 > 1e-9)) return null;
    const 半 = 总长 / 2;
    let 累 = 0;
    for (let i = 1; i < 链.length; i++) {
      const a = 链[i - 1], b = 链[i];
      const d = Math.hypot(b[0] - a[0], b[1] - a[1]);
      if (累 + d >= 半) {
        const t = d > 1e-9 ? (半 - 累) / d : 0;
        return 层到经纬(层, [a[0] + (b[0] - a[0]) * t, a[1] + (b[1] - a[1]) * t]);
      }
      累 += d;
    }
    return 层到经纬(层, 链[链.length - 1]);
  }

  function 线地点名(名) {
    return 地点图层名(名, '大');
  }

  function 找线地点层(旧名) {
    if (!旧名) return null;
    const 目标 = 线地点名(旧名);
    for (const 层 of 图层表) {
      if (!层 || !层.模型 || 层.面 || 是图模型(层.模型)) continue;
      if (层.模型.环.length || 层.模型.开线.length) continue;
      if (!(层.模型.地名 || []).length) continue;
      if (层.名 === 目标) return 层;
    }
    return null;
  }

  // 线改色成新层/线改名时，确保线上有一个大号地点层。
  // 改名时优先复用旧名对应的地点层，避免连续改名生成一串重复地名；
  // 新建线层时旧名为空，总是生成自己的地点层，避免误用同名他层地点。
  function 确保线地点(层, 新名, 旧名 = '') {
    if (!是线模型层(层)) return null;
    const 文 = String(新名 || '').trim();
    if (!文) return null;
    let 地点 = 找线地点层(旧名);
    if (地点) {
      const 名 = 线地点名(文);
      地点.名 = 名;
      地点.模型.元 = 地点.模型.元 || { 宽: 1, 高: 1, 名称: 名 };
      地点.模型.元.名称 = 名;
      for (const 地 of (地点.模型.地名 || [])) {
        地.文 = 文;
        地.号 = '大';
      }
      return 地点;
    }
    const 经纬 = 线代表点(层);
    if (!经纬 || !isFinite(经纬[0]) || !isFinite(经纬[1])) return null;
    const 新层 = 造地点层(文, '大', 经纬[0], 经纬[1], false);
    图层表.push(新层);
    return 新层;
  }

  // 线选色：把当前临时线遮罩复制成一个新线层；复制完成后由调用方删除源链。
  // 不同源层先用与建合并面层相同的正/反贴球面换算搬到基源层坐标。
  function 建线层(罩们, 色, 指定名 = '') {
    const 有效 = [];
    for (const 罩 of (罩们 || [])) {
      const 源 = 图层表.find((l) => l.id === 罩.层id);
      if (源 && 源.模型 && Array.isArray(罩.链) && 罩.链.length >= 2) 有效.push({ 罩, 源 });
    }
    if (!有效.length) return null;
    const 基源 = 有效[0].源, 基摆 = 基源.摆位;
    const 基缩 = 基摆.角径 / Math.max(1e-9, 基源.模型.元.高);
    const 搬点 = (源, p) => {
      if (源 === 基源) return [p[0], p[1]];
      const 源摆 = 源.摆位;
      const 源缩 = 源摆.角径 / Math.max(1e-9, 源.模型.元.高);
      const 弯 = 弯点(p, 源摆.弯曲, ...弯宽高(源.模型));
      const 经纬 = K.贴球面([弯], [源摆.经度, 源摆.纬度], 源缩, -源摆.旋转)[0];
      const 平面 = K.反贴球面(经纬, [基摆.经度, 基摆.纬度], 基缩, -基摆.旋转);
      return 反弯点(平面, 基摆.弯曲, ...弯宽高(基源.模型));
    };
    const 环们 = [], 开线们 = [];
    for (const { 罩, 源 } of 有效) {
      const 是环 = 源.模型.环.includes(罩.链);
      const 点们 = 罩.链.map((p) => 搬点(源, p));
      (是环 ? 环们 : 开线们).push(点们);
    }
    const 层名 = String(指定名 || '').trim() || 下一个线名();
    const 元 = {
      宽: 基源.模型.元.宽, 高: 基源.模型.元.高,
      弯宽: 基源.模型.元.弯宽, 弯高: 基源.模型.元.弯高,
      名称: 层名,
    };
    const 层 = {
      id: 'L' + 下一个层号(),
      名: 层名,
      可见: true,
      透明: isFinite(基源.透明) ? 基源.透明 : 1,
      明度: isFinite(基源.明度) ? 基源.明度 : 1,
      源: null, 组: null,
      面: false,
      摆位: JSON.parse(JSON.stringify(基摆)),
      模型: {
        元,
        环: 环们, 开线: 开线们,
        注记: [], 地名: [],
        级色: {
          环: 环们.map(() => 色),
          开线: 开线们.map(() => 色),
        },
      },
    };
    图层表.push(层);
    请求重定心(层, true);
    return 层;
  }

  // 线改色新层建好后，从源模型删除被复制走的环/开线，并同步级色和面组索引。
  // 面组外环被删时整组移除；洞被删时只从组里去掉该洞，避免留下悬空索引。
  function 删源线链(罩们) {
    const 按层 = new Map();
    for (const 罩 of (罩们 || [])) {
      if (!罩 || !罩.层id || !Array.isArray(罩.链)) continue;
      let 集 = 按层.get(罩.层id);
      if (!集) { 集 = new Set(); 按层.set(罩.层id, 集); }
      集.add(罩.链);
    }
    let 改 = false;
    for (const [层id, 链集] of 按层) {
      const 层 = 图层表.find((l) => l.id === 层id);
      const 模 = 层 && 层.模型;
      if (!模) continue;
      const 旧环 = Array.isArray(模.环) ? 模.环 : [];
      const 旧开 = Array.isArray(模.开线) ? 模.开线 : [];
      const 删环 = new Set(旧环.filter((链) => 链集.has(链)));
      const 删开 = new Set(旧开.filter((链) => 链集.has(链)));
      if (!删环.size && !删开.size) continue;
      const 旧面组 = Array.isArray(模.面组) ? 模.面组 : null;
      // 外环被删的面组已经不存在；它的洞如果也不是别的面组外环，一并删掉，
      // 避免留下一个没有外环、却会被取面组兜底当成独立面的悬空洞。
      if (旧面组 && 旧面组.length) {
        const 其他外 = new Set(旧面组.map((g) => g.外));
        for (const g of 旧面组) {
          if (!删环.has(旧环[g.外])) continue;
          for (const hi of (g.洞 || [])) {
            if (!其他外.has(hi)) 删环.add(旧环[hi]);
          }
        }
      }
      const 旧级 = 模.级色 || {};
      const 旧环色 = Array.isArray(旧级.环) ? 旧级.环 : [];
      const 旧开色 = Array.isArray(旧级.开线) ? 旧级.开线 : [];
      const 新环 = [], 新环色 = [], 环映射 = new Map();
      for (let i = 0; i < 旧环.length; i++) {
        if (删环.has(旧环[i])) continue;
        环映射.set(i, 新环.length);
        新环.push(旧环[i]);
        新环色.push(旧环色[i] == null ? null : 旧环色[i]);
      }
      const 新开 = [], 新开色 = [];
      for (let i = 0; i < 旧开.length; i++) {
        if (删开.has(旧开[i])) continue;
        新开.push(旧开[i]);
        新开色.push(旧开色[i] == null ? null : 旧开色[i]);
      }
      let 新面组 = null;
      if (旧面组 && 旧面组.length) {
        新面组 = [];
        for (const g of 旧面组) {
          const 外 = 环映射.get(g.外);
          if (外 === undefined) continue;
          const 洞 = (g.洞 || []).map((i) => 环映射.get(i)).filter((i) => i !== undefined);
          新面组.push({ 外, 洞 });
        }
      }
      模.环 = 新环;
      模.开线 = 新开;
      模.级色 = { 环: 新环色, 开线: 新开色 };
      if (新面组) 模.面组 = 新面组;
      源失配.add(模);
      标几何脏(模);
      清层GPU(层.id);
      改 = true;
    }
    return 改;
  }

  function 建面层(环, 源层, 填充, 洞, 指定名 = '') {
    const 基 = 源层 || 选中层;
    if (!基 || !基.模型) return null;
    const 洞们 = (洞 || []).filter((h) => Array.isArray(h) && h.length >= 3);
    const 环们 = [环, ...洞们].map((c) => c.map((p) => [p[0], p[1]]));
    const n = 下一个层号();
    const 层名 = String(指定名 || '').trim() || 下一个面名();
    const 层 = {
      id: 'L' + n,
      名: 层名,
      可见: true,
      透明: 0.45,          // 默认半透明；图层栏的「不透明」就是调这个
      明度: 1,
      源: null, 组: null,
      面: true,
      摆位: JSON.parse(JSON.stringify(基.摆位)),
      模型: {
        元: { 宽: 基.模型.元.宽, 高: 基.模型.元.高, 弯宽: 基.模型.元.弯宽, 弯高: 基.模型.元.弯高, 名称: 层名 },
        环: 环们,
        开线: [],
        注记: [], 地名: [],
        级色: { 环: 环们.map(() => null), 开线: [] },
        面组: [{ 外: 0, 洞: 洞们.map((_, i) => i + 1) }],
        填充: 填充 || '#c0392b',
      },
    };
    图层表.push(层);
    请求重定心(层, true);
    return 层;
  }

  // 多选遮罩一次落成一个面层：所有环先搬到第一个有效遮罩的源层坐标，
  // 再按「外环 + 洞」追加面组；不同源层的摆位在这里做正向/逆向换算。
  function 建合并面层(罩们, 色, 指定名 = '') {
    const 有效 = [];
    for (const 罩 of 罩们) {
      const 源 = 图层表.find((l) => l.id === 罩.层id);
      if (源 && 源.模型 && Array.isArray(罩.环) && 罩.环.length >= 3) 有效.push({ 罩, 源 });
    }
    if (!有效.length) return null;
    const 基源 = 有效[0].源;
    const 基摆 = 基源.摆位;
    const 基缩 = 基摆.角径 / Math.max(1e-9, 基源.模型.元.高);
    const 搬点 = (源, p) => {
      if (源 === 基源) return [p[0], p[1]];
      const 源摆 = 源.摆位;
      const 源缩 = 源摆.角径 / Math.max(1e-9, 源.模型.元.高);
      const 弯 = 弯点(p, 源摆.弯曲, ...弯宽高(源.模型));
      const 经纬 = K.贴球面([弯], [源摆.经度, 源摆.纬度], 源缩, -源摆.旋转)[0];
      const 平面 = K.反贴球面(经纬, [基摆.经度, 基摆.纬度], 基缩, -基摆.旋转);
      return 反弯点(平面, 基摆.弯曲, ...弯宽高(基源.模型));
    };
    const 环们 = [];
    const 组们 = [];
    for (const { 罩, 源 } of 有效) {
      const 环 = 罩.环.map((p) => 搬点(源, p));
      const 洞 = (罩.洞 || [])
        .filter((h) => Array.isArray(h) && h.length >= 3)
        .map((h) => h.map((p) => 搬点(源, p)));
      const 外 = 环们.length;
      环们.push(环, ...洞);
      组们.push({ 外, 洞: 洞.map((_, i) => 外 + i + 1) });
    }
    const 层名 = String(指定名 || '').trim() || 下一个面名();
    const 层 = {
      id: 'L' + 下一个层号(),
      名: 层名,
      可见: true,
      透明: 0.45,
      明度: 1,
      源: null, 组: null,
      面: true,
      摆位: JSON.parse(JSON.stringify(基摆)),
      模型: {
        元: { 宽: 基源.模型.元.宽, 高: 基源.模型.元.高, 弯宽: 基源.模型.元.弯宽, 弯高: 基源.模型.元.弯高, 名称: 层名 },
        环: 环们,
        开线: [],
        注记: [], 地名: [],
        级色: { 环: 环们.map(() => null), 开线: [] },
        面组: 组们,
        填充: 色 || '#c0392b',
      },
    };
    图层表.push(层);
    请求重定心(层, true);
    return 层;
  }

  function 建面(环, 源层, 洞) {
    const 层 = 建面层(环, 源层, undefined, 洞);
    if (!层) return null;
    选中底图 = false;
    设当前层(层.id);
    记历史(); 刷空态();
    return 层;
  }

  // 一次选色：所有临时遮罩合并进同一个新面层；整批只记一条撤销
  function 提交面遮罩(色, 指定名 = '') {
    if (!面遮罩们.length) return 0;
    const 名 = String(指定名 || '').trim();
    const 有效 = 面遮罩们.filter((罩) => {
      const 源 = 图层表.find((l) => l.id === 罩.层id);
      return 源 && 源.模型 && Array.isArray(罩.环) && 罩.环.length >= 3;
    });
    const 层 = 有效.length === 1
      ? 建面层(有效[0].环, 图层表.find((l) => l.id === 有效[0].层id), 色, 有效[0].洞, 名)
      : (有效.length ? 建合并面层(有效, 色, 名) : null);
    if (面遮罩们.length) 面遮罩版本++;
    面遮罩们 = [];
    面上次色 = 色;
    if (!层) { 画(); return 0; }
    // 有名字时，同时在该面的几何中心放一个大号地点；一层面一地名，两个层同一条历史。
    if (名) {
      const 中心 = 面几何中心(层);
      if (中心) {
        const 地点层 = 造地点层(名, '大', 中心[0], 中心[1], false);
        图层表.push(地点层);
      }
    }
    // 新面层落成后要成为当前层，否则紧接着切绘制工具会把线画到旧层上。
    选中底图 = false;
    设当前层(层.id);
    记历史();
    刷空态();
    刷图层列表();
    画();
    return 1;
  }

  // 把被选中的那条线加粗描一遍
  function 画高亮线() {
    if (工具 !== '线' || !高亮链 || !选中层 || 高亮层 !== 选中层.id) return;
    const 屏 = 加密链(高亮链, false).map(平面到屏幕);
    const 片们 = 拆接缝(屏.filter(Boolean));
    const 描 = (色, 宽) => {
      上.strokeStyle = 色; 上.lineWidth = 宽;
      for (const 片 of 片们) {
        if (片.length < 2) continue;
        上.beginPath();
        上.moveTo(片[0][0], 片[0][1]);
        for (let i = 1; i < 片.length; i++) 上.lineTo(片[i][0], 片[i][1]);
        上.stroke();
      }
    };
    上.save();
    上.lineJoin = 'round'; 上.lineCap = 'round';
    描('rgba(250, 246, 238, 0.9)', 5.5);   // 先垫一圈米白，红线才不会和底图糊在一起
    描(配色.强调, 2.6);
    上.restore();
  }

  // 拖动吸附时，在目标顶点上套一个圈
  function 画吸附点() {
    if (工具 !== '顶点' || !拖拽 || 拖拽.型 !== '点' || !拖拽.吸附) return;
    const s = 拖拽.吸附.屏;
    if (!s) return;
    上.save();
    上.strokeStyle = 配色.强调;
    上.lineWidth = 1.6;
    上.beginPath();
    上.arc(s[0], s[1], 7, 0, Math.PI * 2);
    上.stroke();
    上.restore();
  }

  // D0/D1：顶点投影缓冲区与块包围盒。按需扩容，跨帧复用，避免每帧分配几十万个对象。
  const 顶点屏 = { 链号: new Int32Array(0), 位: new Int32Array(0), x: new Float32Array(0), y: new Float32Array(0), 数: 0, 容量: 0 };
  const 顶点格 = new Set();   // 屏幕空间去重网格，跨帧复用
  // 命中用的屏幕空间桶：画顶点时顺带建立，找顶点/找吸附只查指针附近 3×3 格。
  const 顶点网格 = { 键: '', 视键: '', 模型: null, 链表: [], 桶: new Map(), 格: 12 };

  // 视键不含几何版本：拖单个顶点时点/链结构不变，其它点的屏幕位置仍然有效。
  function 当前顶点视键() {
    if (!模型) return '';
    const [宽, 高] = 尺寸();
    const 信息 = 取模型信息(模型);
    return [
      信息.编号, 参数.经度, 参数.纬度, 参数.角径, 参数.旋转, 参数.弯曲,
      模型.元.宽, 模型.元.高, 模型.元.弯宽, 模型.元.弯高,
      宽, 高, dpr, 投影项.名, 视图.经度, 视图.纬度, 视图.倍率, 视图.转角 || 0,
      球四元数.join(','), 模型.环.length, 模型.开线.length, 取总点(模型),
    ].join('|');
  }
  function 当前顶点键() {
    return 模型 ? 当前顶点视键() + '|' + 取几何版本(模型) : '';
  }

  // 模型空间网格：与视角无关，低倍率/视角刚变、屏幕网格还热不了时用它兜底。
  // 格子数按模型 bbox 固定 128×128；查询时把屏幕半径换算回模型单位再取候选。
  const 顶点模网 = new WeakMap();
  function 取模网(模) {
    const 信息 = 取模型信息(模);
    const 旧 = 顶点模网.get(模);
    if (旧 && 旧.编号 === 信息.编号 && 旧.版本 === 信息.版本) return 旧;
    const 盒 = 模型框(模);
    if (!盒) return null;
    const 宽 = 盒[2] - 盒[0], 高 = 盒[3] - 盒[1];
    const 格 = Math.max(1e-9, Math.max(宽, 高) / 128);
    const 桶 = new Map();
    const 链表 = 模.环.concat(模.开线);
    for (let 链号 = 0; 链号 < 链表.length; 链号++) {
      const 链 = 链表[链号];
      for (let i = 0; i < 链.length; i++) {
        const p = 链[i];
        if (!p) continue;
        const x = Number(p[0]), y = Number(p[1]);
        if (!isFinite(x) || !isFinite(y)) continue;
        const ix = Math.floor((x - 盒[0]) / 格), iy = Math.floor((y - 盒[1]) / 格);
        const 键 = ix * 1000 + iy;
        let 组 = 桶.get(键);
        if (!组) { 组 = []; 桶.set(键, 组); }
        组.push(链号 * 1e7 + i);
      }
    }
    const 项 = { 编号: 信息.编号, 版本: 信息.版本, 盒, 格, 桶, 链表 };
    顶点模网.set(模, 项);
    return 项;
  }

  function 模网找(网, px, py, 半径, 拖拽) {
    if (!网) return null;
    const m0 = 屏幕到模型(px, py);
    const mx = 屏幕到模型(px + 半径, py);
    const my = 屏幕到模型(px, py + 半径);
    if (!m0 || !mx || !my) return null;
    const rx = Math.hypot(mx[0] - m0[0], mx[1] - m0[1]);
    const ry = Math.hypot(my[0] - m0[0], my[1] - m0[1]);
    const 格 = 网.格;
    let n = Math.ceil(Math.max(rx, ry) / 格) + 1;
    if (n > 16) n = 16;
    const cx = Math.floor((m0[0] - 网.盒[0]) / 格), cy = Math.floor((m0[1] - 网.盒[1]) / 格);
    let 近 = null, 最 = 半径;
    for (let dx = -n; dx <= n; dx++) {
      for (let dy = -n; dy <= n; dy++) {
        const 组 = 网.桶.get((cx + dx) * 1000 + (cy + dy));
        if (!组) continue;
        for (const v of 组) {
          const 链 = 网.链表[Math.floor(v / 1e7)], 位 = v % 1e7;
          if (!链) continue;
          if (拖拽 && 链 === 拖拽.链 && 位 === 拖拽.位) continue;
          const s = 平面到屏幕(链[位]);
          if (!s) continue;
          const d = Math.hypot(s[0] - px, s[1] - py);
          if (d <= 最) { 最 = d; 近 = { 链, 位, 屏: s, 点: 链[位] }; }
        }
      }
    }
    return 近;
  }
  function 备顶点屏(数) {
    if (数 <= 顶点屏.容量) return;
    let 容 = Math.max(1024, 顶点屏.容量 || 1024);
    while (容 < 数) 容 *= 2;
    顶点屏.链号 = new Int32Array(容);
    顶点屏.位 = new Int32Array(容);
    顶点屏.x = new Float32Array(容);
    顶点屏.y = new Float32Array(容);
    顶点屏.容量 = 容;
  }

  // 原始顶点的单位球向量缓存：球面绘制时每帧只做与着色器同源的矩阵变换，
  // 不再重复 弯点→贴球面→d3 投影。按几何/摆位/元/弯框键失效。
  // 只给“通过视口裁剪的块”构建单位球向量；整层都在屏外时不构建，
  // 首次进 10x 也从整层 300k 降到只算可见的几十块。块随几何版本更新，
  // 摆位变化时用 球键 判断是否重算。
  function 取块球(块, 链, 链号, 键, 摆, 缩, 扫, 框) {
    if (块.球键 === 键) return 块.球点;
    // 线数据构建时已经顺便算过原始点的单位球向量；这里直接切视图，不再重算。
    const 线项 = 线缓存.get(模型);
    const 原球 = 线项 && 线项.命中键 === 键 && 线项.原球们 && 线项.原球们[链号];
    if (原球 && 原球.length >= 块.止 * 3) {
      块.球点 = 原球.subarray(块.起 * 3, 块.止 * 3);
      块.球键 = 键;
      return 块.球点;
    }
    const 数 = 块.止 - 块.起;
    const 点们 = new Float32Array(数 * 3);
    for (let k = 0; k < 数; k++) {
      const p = 链[块.起 + k];
      const 弯 = 弯点([Number(p[0]), Number(p[1])], 扫, ...框);
      const 经纬 = K.贴球面([弯], [摆.经度, 摆.纬度], 缩, -摆.旋转)[0];
      const v = K.向量(经纬[0], 经纬[1]);
      点们[k * 3] = v[0]; 点们[k * 3 + 1] = v[1]; 点们[k * 3 + 2] = v[2];
    }
    块.球键 = 键; 块.球点 = 点们;
    return 点们;
  }

  // 顶点块缓存：每条链按固定点数切块，缓存模型坐标 bbox；只随几何版本失效。
  // 绘制工具在模型不变时可直接用块 bbox 跳过屏幕外的大段点，避免逐点投影。
  const 顶点块缓存 = new WeakMap();
  const 顶点块大小 = 1024;
  function 取顶点块(模) {
    const 信息 = 取模型信息(模);
    const 旧 = 顶点块缓存.get(模);
    if (旧 && 旧.编号 === 信息.编号 && 旧.版本 === 信息.版本) return 旧.链块们;
    const 链块们 = [];
    const 建链 = (链) => {
      const 块们 = [];
      for (let 起 = 0; 起 < 链.length; 起 += 顶点块大小) {
        const 止 = Math.min(链.length, 起 + 顶点块大小);
        let x0 = Infinity, y0 = Infinity, x1 = -Infinity, y1 = -Infinity;
        for (let i = 起; i < 止; i++) {
          const p = 链[i];
          if (!p) continue;
          const x = Number(p[0]), y = Number(p[1]);
          if (!isFinite(x) || !isFinite(y)) continue;
          if (x < x0) x0 = x; if (y < y0) y0 = y;
          if (x > x1) x1 = x; if (y > y1) y1 = y;
        }
        块们.push({ 起, 止, x0, y0, x1, y1 });
      }
      链块们.push(块们);
    };
    for (const 链 of 模.环) 建链(链);
    for (const 链 of 模.开线) 建链(链);
    顶点块缓存.set(模, { 编号: 信息.编号, 版本: 信息.版本, 链块们 });
    return 链块们;
  }

  // 块包围盒四条边的采样点单位球向量。和块内顶点一样按几何/摆位键缓存：
  // 纯旋转不重算，块屏框快 每帧只做与着色器同源的矩阵变换。
  function 取块框球(块, 键, 摆, 缩, 扫, 框) {
    if (块.框球键 === 键) return 块.框球;
    const N = 6;
    const 点 = new Float32Array((N + 1) * 4 * 3);
    let o = 0;
    const 收 = (u, v) => {
      const 弯 = 弯点([u, v], 扫, ...框);
      const 经纬 = K.贴球面([弯], [摆.经度, 摆.纬度], 缩, -摆.旋转)[0];
      if (!经纬 || !isFinite(经纬[0]) || !isFinite(经纬[1])) {
        点[o++] = NaN; 点[o++] = NaN; 点[o++] = NaN;
        return;
      }
      const q = K.向量(经纬[0], 经纬[1]);
      点[o++] = q[0]; 点[o++] = q[1]; 点[o++] = q[2];
    };
    for (let i = 0; i <= N; i++) {
      const t = i / N;
      收(块.x0 + (块.x1 - 块.x0) * t, 块.y0);
      收(块.x0 + (块.x1 - 块.x0) * t, 块.y1);
      收(块.x0, 块.y0 + (块.y1 - 块.y0) * t);
      收(块.x1, 块.y0 + (块.y1 - 块.y0) * t);
    }
    块.框球 = 点; 块.框球键 = 键;
    return 点;
  }

  // 块的屏幕 AABB。返回 null 表示“不要裁”（有采样点落到背面，保守处理）；
  // 返回 '空' 表示块完全在背面，可整块跳过。
  function 块屏框(块) {
    if (!块 || !isFinite(块.x0)) return '空';
    let x0 = Infinity, y0 = Infinity, x1 = -Infinity, y1 = -Infinity;
    let 有效 = 0, 缺 = false;
    const 收 = (u, v) => {
      const p = 平面到屏幕([u, v]);
      if (!p || !isFinite(p[0]) || !isFinite(p[1])) { 缺 = true; return; }
      有效++;
      if (p[0] < x0) x0 = p[0];
      if (p[1] < y0) y0 = p[1];
      if (p[0] > x1) x1 = p[0];
      if (p[1] > y1) y1 = p[1];
    };
    const N = 6;
    for (let i = 0; i <= N; i++) {
      const t = i / N;
      收(块.x0 + (块.x1 - 块.x0) * t, 块.y0);
      收(块.x0 + (块.x1 - 块.x0) * t, 块.y1);
      收(块.x0, 块.y0 + (块.y1 - 块.y0) * t);
      收(块.x1, 块.y0 + (块.y1 - 块.y0) * t);
    }
    if (!有效) return '空';
    if (缺) return null;
    return [x0 - 24, y0 - 24, x1 + 24, y1 + 24];
  }

  // 顶点模式下把当前层的每个顶点画成小圆点
  function 画顶点() {
    if (!选中 || !模型) return;
    if (工具 !== '顶点' && 工具 !== '绘制') return;

    // 已有顶点在低倍率下不画，避免整张地图变成一片点；
    // 但「绘制」正在放的这条链必须始终可见，否则新层落点没有任何反馈。
    const 显示已有点 = 视图.倍率 >= 9.999;
    const 总点 = 取总点(模型);
    性能计.点总 += 总点;
    if (显示已有点) {
      const 链表 = 模型.环.concat(模型.开线);
      const [宽, 高] = 尺寸();
      const 边距 = 12;
      // 拖顶点时几何每帧变化，块缓存会反复失效；退回全量投影（编辑路径可接受）。
      const 点拖中 = !!(拖拽 && 拖拽.型 === '点');
      const 链块们 = 点拖中 ? null : 取顶点块(模型);
      const 要快 = !!投影项.球 && !点拖中;
      let 快M = null, 屏缩 = 0, 快cos = 1, 快sin = 0;
      const 快键 = 要快 ? 命中键(模型, 参数).join('|') : '';
      const 层缩 = Math.abs(Number(参数.角径)) / Math.max(1e-9, 模型.元.高);
      const 快扫 = Number(参数.弯曲) || 0;
      const 快框 = 弯宽高(模型);
      // 视口裁剪通过后再准备矩阵和该块的单位球向量；整层都在屏外时不构建。
      const 准备快投 = () => {
        if (快M) return;
        快M = 球矩阵();
        屏缩 = 球基准() * 视图.倍率;
        const 转 = (视图.转角 || 0) * Math.PI / 180;
        快cos = Math.cos(转); 快sin = Math.sin(转);
      };
      // 大块的屏幕包围盒也走快投：采样向量按快键缓存，旋转时不再对每个
      // 采样点重复 弯点/贴球面/d3 投影。仅用于球面；平面/拖点继续用 块屏框。
      const 块屏框快 = (块) => {
        if (!块 || !isFinite(块.x0)) return '空';
        const 球 = 取块框球(块, 快键, 参数, 层缩, 快扫, 快框);
        let x0 = Infinity, y0 = Infinity, x1 = -Infinity, y1 = -Infinity;
        let 有效 = 0, 缺 = false;
        for (let o = 0; o < 球.length; o += 3) {
          const x = 球[o], y = 球[o + 1], z = 球[o + 2];
          if (!isFinite(x) || !isFinite(y) || !isFinite(z)) { 缺 = true; continue; }
          const px = 快M[0][0] * x + 快M[0][1] * y + 快M[0][2] * z;
          if (px <= 0) { 缺 = true; continue; }
          const py = 快M[1][0] * x + 快M[1][1] * y + 快M[1][2] * z;
          const pz = 快M[2][0] * x + 快M[2][1] * y + 快M[2][2] * z;
          const qx = py, qy = -pz;
          const sx = (qx * 快cos + qy * 快sin) * 屏缩 + 宽 / 2;
          const sy = (qy * 快cos - qx * 快sin) * 屏缩 + 高 / 2;
          有效++;
          if (sx < x0) x0 = sx;
          if (sy < y0) y0 = sy;
          if (sx > x1) x1 = sx;
          if (sy > y1) y1 = sy;
        }
        if (!有效) return '空';
        if (缺) return null;
        return [x0 - 24, y0 - 24, x1 + 24, y1 + 24];
      };
      备顶点屏(总点);
      let 数 = 0, 可见 = 0;
      const t投 = performance.now();
      const 加屏 = (链号, i, 链) => {
        const s = 平面到屏幕(链[i]);
        if (!s) return;
        if (s[0] < -边距 || s[0] > 宽 + 边距 || s[1] < -边距 || s[1] > 高 + 边距) return;
        顶点屏.链号[数] = 链号; 顶点屏.位[数] = i;
        顶点屏.x[数] = s[0]; 顶点屏.y[数] = s[1];
        数++;
        if (s[0] >= 0 && s[0] <= 宽 && s[1] >= 0 && s[1] <= 高) 可见++;
      };
      const 快加屏 = (链号, i, 块) => {
        const 点们 = 块.球点;
        if (!点们) return;
        const o = (i - 块.起) * 3;
        const x = 点们[o], y = 点们[o + 1], z = 点们[o + 2];
        if (!isFinite(x) || !isFinite(y) || !isFinite(z)) return;
        const px = 快M[0][0] * x + 快M[0][1] * y + 快M[0][2] * z;
        if (px <= 0) return;
        const py = 快M[1][0] * x + 快M[1][1] * y + 快M[1][2] * z;
        const pz = 快M[2][0] * x + 快M[2][1] * y + 快M[2][2] * z;
        const qx = py, qy = -pz;
        const sx = (qx * 快cos + qy * 快sin) * 屏缩 + 宽 / 2;
        const sy = (qy * 快cos - qx * 快sin) * 屏缩 + 高 / 2;
        if (sx < -边距 || sx > 宽 + 边距 || sy < -边距 || sy > 高 + 边距) return;
        顶点屏.链号[数] = 链号; 顶点屏.位[数] = i;
        顶点屏.x[数] = sx; 顶点屏.y[数] = sy;
        数++;
        if (sx >= 0 && sx <= 宽 && sy >= 0 && sy <= 高) 可见++;
      };
      for (let 链号 = 0; 链号 < 链表.length; 链号++) {
        const 链 = 链表[链号];
        const 块们 = 链块们 && 链块们[链号];
        if (块们) {
          for (const 块 of 块们) {
            // 小块不值得先做包围盒采样：块屏框固定要投影 28 个采样点，
            // 比直接快投块内几十个点还贵。很多条短链（如群岛）时尤其明显。
            if (块.止 - 块.起 >= 128) {
              if (要快) 准备快投();
              const t块 = performance.now();
              const 框 = 要快 ? 块屏框快(块) : 块屏框(块);
              性能计.块框 += performance.now() - t块;
              if (框 === '空') continue;
              if (框 && (框[2] < 0 || 框[0] > 宽 || 框[3] < 0 || 框[1] > 高)) continue;
            }
            if (要快) {
              准备快投();
              const t球 = performance.now();
              取块球(块, 链, 链号, 快键, 参数, 层缩, 快扫, 快框);
              性能计.点球建 += performance.now() - t球;
            }
            for (let i = 块.起; i < 块.止; i++) {
              if (要快) 快加屏(链号, i, 块); else 加屏(链号, i, 链);
            }
          }
        } else {
          for (let i = 0; i < 链.length; i++) 加屏(链号, i, 链);
        }
      }
      顶点屏.数 = 数;
      性能计.点投 += performance.now() - t投;
      性能计.点可见 += 可见;

      const t网 = performance.now();
      顶点网格.桶.clear();
      for (let k = 0; k < 数; k++) {
        const 键 = Math.floor(顶点屏.x[k] / 12) * 200000 + Math.floor(顶点屏.y[k] / 12);
        let 桶 = 顶点网格.桶.get(键);
        if (!桶) { 桶 = []; 顶点网格.桶.set(键, 桶); }
        桶.push(k);
      }
      顶点网格.链表 = 链表;
      顶点网格.模型 = 模型;
      顶点网格.视键 = 当前顶点视键();
      顶点网格.键 = 顶点网格.视键 + '|' + 取几何版本(模型);
      性能计.网建 += performance.now() - t网;

      const t画 = performance.now();
      上.lineWidth = 1;
      上.strokeStyle = 配色.强调;
      上.fillStyle = 配色.画布;
      // 屏幕空间去重：可见点越多，格子越大，限制绘制数量；编辑用的真实点不受影响。
      const 格 = Math.max(3, Math.min(14, 3 * Math.sqrt(Math.max(1, 可见) / 30000)));
      顶点格.clear();
      let 画数 = 0, 悬点 = null;
      上.beginPath();
      for (let k = 0; k < 数; k++) {
        const 链 = 链表[顶点屏.链号[k]], i = 顶点屏.位[k];
        const 悬 = 工具 === '绘制' && 绘制悬停 && 绘制悬停.链 === 链 && 绘制悬停.位 === i;
        const x = 顶点屏.x[k], y = 顶点屏.y[k];
        const 键 = Math.floor(x / 格) * 200000 + Math.floor(y / 格);
        const 已有 = 顶点格.has(键);
        顶点格.add(键);
        if (悬) { 悬点 = [x, y]; continue; }
        if (已有) continue;
        上.moveTo(x + 2.4, y);
        上.arc(x, y, 2.4, 0, Math.PI * 2);
        画数++;
      }
      if (画数) { 上.fill(); 上.stroke(); }
      if (悬点) {
        上.beginPath();
        上.arc(悬点[0], 悬点[1], 5.6, 0, Math.PI * 2);
        上.fill();
        上.stroke();
      }
      性能计.点画 += performance.now() - t画;
    }

    // 正在画的这条链：点也必须显示，否则看不到落点与吸附目标
    if (工具 === '绘制' && 绘制态) {
      上.lineWidth = 1;
      上.strokeStyle = 配色.强调;
      上.fillStyle = 配色.强调;
      for (let i = 0; i < 绘制态.链.length; i++) {
        const s = 平面到屏幕(绘制态.链[i]);
        if (!s) continue;
        const 悬 = 绘制悬停 && 绘制悬停.链 === 绘制态.链 && 绘制悬停.位 === i;
        上.beginPath();
        上.arc(s[0], s[1], 悬 ? 5.6 : 3, 0, Math.PI * 2);
        上.fill();
        上.strokeStyle = 配色.画布;
        上.stroke();
        上.strokeStyle = 配色.强调;
      }
    }

    // 低倍率时已有顶点不显示，但绘制悬停到可吸附的顶点要单独给一个圈。
    if (工具 === '绘制' && !显示已有点 && 绘制悬停 && 绘制悬停.链) {
      const p = 绘制悬停.链[绘制悬停.位];
      const s = p ? 平面到屏幕(p) : null;
      if (s) {
        上.lineWidth = 1;
        上.fillStyle = 配色.强调;
        上.strokeStyle = 配色.画布;
        上.beginPath();
        上.arc(s[0], s[1], 5.6, 0, Math.PI * 2);
        上.fill();
        上.stroke();
      }
    }
    // 孤立点也要有可点中的悬停反馈；它不属于任何链，上面的链循环不会覆盖它。
    if (工具 === '绘制' && 绘制悬停 && 绘制悬停.注记 && 绘制悬停.屏) {
      const s = 绘制悬停.屏;
      上.lineWidth = 1;
      上.fillStyle = 配色.强调;
      上.strokeStyle = 配色.画布;
      上.beginPath();
      上.arc(s[0], s[1], 5.6, 0, Math.PI * 2);
      上.fill();
      上.stroke();
    }
  }

  /* ── 撤销 / 重做 ── */

  const 历史 = { 栈: [], 位: -1, 上限: 40, 字节: 0, 字节上限: 48 * 1024 * 1024, 最少保留: 5 };

  // 统一压栈：按条数和字符预算双重裁剪；大图层不会因为 40 份全量快照长期占住几百 MB。
  function 压历史(文) {
    if (历史.位 < 历史.栈.length - 1) {
      历史.栈 = 历史.栈.slice(0, 历史.位 + 1);
      历史.字节 = 历史.栈.reduce((n, s) => n + s.length, 0);
    }
    历史.栈.push(文);
    历史.字节 += 文.length;
    while (历史.栈.length > 历史.上限 ||
           (历史.栈.length > 历史.最少保留 && 历史.字节 > 历史.字节上限)) {
      const 旧 = 历史.栈.shift();
      历史.字节 -= 旧 ? 旧.length : 0;
    }
    历史.位 = 历史.栈.length - 1;
  }

  // 选中层不属于历史状态：默认不写进快照，撤销/重做就不会改当前选中。
  // 只有持久化（保存）时传 true 才带上，刷新后仍能回到上次选中的层。
  function 快照内部(含选 = false) {
    return JSON.stringify({
      层号,
      组们: 图层组们.map((g) => ({ id: g.id, 名: g.名, 收起: !!g.收起, 透明: g.透明 == null ? 1 : g.透明, 明度: g.明度 == null ? 1 : g.明度, 统一: !!g.统一 })),
      ...(含选 ? { 选: 选中层 ? 选中层.id : null } : {}),
      // 有 源 且未编辑的层只存源；编辑过或手画的层只存模型，避免每步同时深拷贝两份几何。
      层: 图层表.filter((l) => !l.临时).map((l) => {
        const 用源 = !!(l.源 && l.模型 && !源失配.has(l.模型) && !(l.模型.面组 && l.模型.面组.length));
        return {
          id: l.id, 名: l.名, 可见: l.可见, 透明: l.透明, 明度: l.明度, 面: !!l.面, 组: l.组 || null, 摆位: l.摆位,
          源: 用源 ? l.源 : null,
          模型: (!用源 && l.模型) ? 模型速存(l.模型) : null,
          色: (l.模型 && l.模型.级色) || null,
          填充: (l.模型 && l.模型.填充) || null,
        };
      }),
      // 底图可能有多张：逐张按 id 存，恢复时才不会把 B2 的透明度套到 B1 上
      底图项们: (window.底图 && window.底图.项列表 ? window.底图.项列表() : []).map((it) => ({
        id: it.id, 可见: it.可见, 透明: it.透明度, 明度: it.明度,
      })),
      底图: { 可见: 底图层.可见, 透明: 底图层.透明, 明度: 底图层.明度 },
      地形: 地形导出(),
      绘制: 绘制态 ? JSON.parse(JSON.stringify(绘制态)) : null,
    });
  }

  function 恢复快照(文, 用快照选 = false) {
    恢复中 = true;
    const o = JSON.parse(文);
    地形导入(o.地形);
    图层组们 = Array.isArray(o.组们) ? o.组们.filter((g) => g && g.id).map((g) => ({
      id: String(g.id), 名: String(g.名 || '分组'), 收起: !!g.收起,
      透明: isFinite(g.透明) ? Math.max(0, Math.min(1, g.透明)) : 1,
      明度: isFinite(g.明度) ? g.明度 : 1,
      统一: !!g.统一,
    })) : [];
    const 快照组ids = new Set(图层组们.map((g) => g.id));
    // 撤销/重做默认保留当前选中层（只要它还在恢复后的图层表里），不读取快照里的 选；
    // 只有启动恢复（读取缓存）才用快照里保存的选中，作为刷新后的初始选中。
    const 旧选 = 选中层 ? 选中层.id : null;
    const 旧多选 = [...多选];
    const 继承底图 = 选中底图 && !旧选;
    绘制态 = o.绘制 ? JSON.parse(JSON.stringify(o.绘制)) : null;
    绘制悬停 = null;
    const 快照底图 = Array.isArray(o.底图项们) ? o.底图项们 : null;
    // 启动时先恢复快照、后加载底图：此时 项列表() 还是空的。绝不能在这里
    // 写 底图栈，否则会把 IndexedDB 里已有的底图栈清空（刷新两次后底图全丢）。
    const 现有 = (window.底图 && window.底图.项列表) ? window.底图.项列表() : [];
    const 命中底图 = 快照底图
      ? 快照底图.filter((b) => b && b.id && 现有.some((it) => it.id === b.id))
      : [];
    if (命中底图.length) {
      for (const b of 命中底图) {
        const 可见 = b.可见 !== false;
        let 透明 = isFinite(b.透明) ? b.透明 : 0.7;
        if (可见 && 透明 <= 0.001) 透明 = 0.7;   // 旧快照里的坏值，撤销时修回
        window.底图.设可见(可见, b.id);
        window.底图.设透明度(透明, b.id);
        window.底图.设明度(isFinite(b.明度) ? b.明度 : 1, b.id);
      }
      存底图栈();
      const 当前 = 现有.find((it) => it.id === 选中底图项) || 现有.find((it) => it.id === 底图层.id);
      if (当前) {
        底图层.可见 = 当前.可见;
        底图层.透明 = 当前.透明度;
        底图层.明度 = 当前.明度;
      }
    } else if (!快照底图 && o.底图) {
      底图层.可见 = o.底图.可见 !== false;
      底图层.透明 = isFinite(o.底图.透明) ? o.底图.透明 : 0.7;
      if (底图层.可见 && 底图层.透明 <= 0.001) 底图层.透明 = 0.7;   // 旧快照里的坏值，撤销时修回
      底图层.明度 = isFinite(o.底图.明度) ? o.底图.明度 : 1;
      应用底图属性();
    }
    // 撤销/重做会整表换掉 模型，先把线遮罩按「层 + 环/开线 + 序号」记下来，
    // 换完再绑回新数组；否则高亮还指着拖动前的旧链，线回去了、高亮停在原处。
    const 旧线遮罩 = 线遮罩们.map((罩) => {
      const 层 = 图层表.find((l) => l.id === 罩.层id);
      if (!层 || !层.模型) return null;
      let 类 = '环', 号 = 层.模型.环.indexOf(罩.链);
      if (号 < 0) { 类 = '开线'; 号 = 层.模型.开线.indexOf(罩.链); }
      return 号 >= 0 ? { 层id: 罩.层id, 类, 号 } : null;
    }).filter(Boolean);
    for (const l of 图层表) 清层GPU(l.id);
    图层表 = o.层.map((l) => {
      const 解 = l.源 ? K.解析geojson(l.源) : { 元: { 宽: 1, 高: 1 }, 链: [], 注记点: [] };
      const 链 = 解.链 || [];
      // 没有 源（合并、手画）的层带着 模型 一起存，直接深拷贝回来
      const 模型 = l.模型 ? JSON.parse(JSON.stringify(l.模型)) : {
        元: Object.assign({}, 解.元, { 名称: l.名 }),
        环: 链.filter((c) => c.闭合).map((c) => c.顶点),
        开线: 链.filter((c) => !c.闭合).map((c) => c.顶点),
        注记: ((解.注记点) || []).map((d) => d.坐标),
        地名: [],
        级色: { 环: [], 开线: [] },
        面组: [],
        不填环: true,
      };
      模型.级色 = l.色 || 模型.级色 || { 环: [], 开线: [] };
      if (l.填充) 模型.填充 = l.填充;
      if (l.源) 模型.不填环 = true;   // 旧缓存也按“导入环只描边”处理
      // 旧格式可能同时带 源 和 模型；模型优先，并标记源失配，之后快照只存模型。
      if (l.模型 && l.源) 源失配.add(模型);
      return {
        id: l.id, 名: l.名, 可见: l.可见, 透明: l.透明, 明度: isFinite(l.明度) ? l.明度 : 1, 面: !!l.面 || !!模型.填充, 源: l.源,
        组: 快照组ids.has(l.组) ? l.组 : null, 摆位: l.摆位,
        模型,
      };
    });
    重整图层表();
    迁移组统一值(图层组们, 图层表);
    线遮罩们 = 旧线遮罩.map((x) => {
      const 层 = 图层表.find((l) => l.id === x.层id);
      const 链 = 层 && 层.模型 ? 层.模型[x.类][x.号] : null;
      return 链 ? { 层id: x.层id, 链 } : null;
    }).filter(Boolean);
    层号 = o.层号 || 层号;
    if (面遮罩们.length) 面遮罩版本++;
    面遮罩们 = [];
    高亮链 = null; 高亮层 = null;
    const 新ids = new Set(图层表.map((l) => l.id));
    let 选 = null;
    if (用快照选 && o.选 && 新ids.has(o.选)) 选 = o.选;
    else if (旧选 && 新ids.has(旧选)) 选 = 旧选;
    else if (!继承底图 && 图层表.length) 选 = 图层表[图层表.length - 1].id;
    if (选) {
      const 有效ids = new Set([...新ids, ...((window.底图 && window.底图.项列表) ? window.底图.项列表().map((it) => it.id) : [])]);
      const 留多选 = 旧多选.filter((id) => 有效ids.has(id));
      if (旧选 && 选 === 旧选 && 留多选.length > 1) {
        // 当前是多选：撤销时保持多选，不因为设当前层收成一层
        多选 = new Set(留多选);
        多选.add(选);
        多选锚 = 选;
        设当前层(选, true);
      } else {
        设当前层(选);
      }
    } else {
      设当前层(null, 继承底图);
    }
    清命中缓存(); 清理失效引用();
    重绑绘制态();
    刷空态();
    恢复中 = false;
    void 补图层图();
  }

  function 记历史内部() {
    if (恢复中 || 自动修复中) return;
    压历史(快照());
    保存();
  }

  // 连续键操作合并：同一种键在窗口内的后续动作不再压栈，撤销时整段一起退回。
  // 绘制拖动会持续向大模型里加点；300ms 一次全量快照在几万点的层上等于每秒
  // 冻结好几次（快照要深拷贝所有手画层），高倍率下尤其明显。绘制单独放宽到 800ms，
  // 把拖动中的快照次数压到约三分之一；撤销仍按 800ms 合并成段。
  const 合并 = { 键: '', 时: 0 };
  function 记历史合并(键) {
    const 现 = (window.performance && performance.now) ? performance.now() : Date.now();
    const 窗 = 键 === '绘制' ? 800 : 300;
    if (键 && 键 === 合并.键 && 现 - 合并.时 < 窗) return;   // 窗口内只记一次，且不重置窗口
    合并.键 = 键; 合并.时 = 现;
    记历史();
  }
  
  // 以当前状态作为撤销基线，让第一个动作也能撤回
  function 重置历史() {
    历史.栈 = [];
    历史.字节 = 0;
    历史.位 = -1;
    压历史(快照());
    合并.键 = ''; 合并.时 = 0;
  }
  
  function 撤销() {
    if (历史.位 <= 0) return;
    历史.位--;
    恢复快照(历史.栈[历史.位]);
    保存();
  }

  function 重做() {
    if (历史.位 >= 历史.栈.length - 1) return;
    历史.位++;
    恢复快照(历史.栈[历史.位]);
    保存();
  }

  /* ── 本地缓存（IndexedDB） ── */

  const 库 = { db: null, 定时: 0, 排时: 0 };

  function 开库() {
    return new Promise((ok) => {
      try {
        const r = indexedDB.open('awuwa-map', 1);
        r.onupgradeneeded = () => r.result.createObjectStore('kv');
        r.onsuccess = () => { 库.db = r.result; ok(库.db); };
        r.onerror = () => ok(null);
      } catch (错) { ok(null); }
    });
  }

  function 库写(键, 值) {
    // 返回 Promise：页面随时可能刷新，导入/删除后必须等事务落盘再算完成
    if (!库.db) return Promise.resolve(false);
    return new Promise((ok) => {
      try {
        const t = 库.db.transaction('kv', 'readwrite');
        t.objectStore('kv').put(值, 键);
        t.oncomplete = () => ok(true);
        t.onerror = t.onabort = () => ok(false);
      } catch (错) { ok(false); }
    });
  }

  function 库删(键) {
    if (!库.db) return Promise.resolve(false);
    return new Promise((ok) => {
      try {
        const t = 库.db.transaction('kv', 'readwrite');
        t.objectStore('kv').delete(键);
        t.oncomplete = () => ok(true);
        t.onerror = t.onabort = () => ok(false);
      } catch (错) { ok(false); }
    });
  }

  function 库读(键) {
    return new Promise((ok) => {
      if (!库.db) { ok(null); return; }
      try {
        const r = 库.db.transaction('kv', 'readonly').objectStore('kv').get(键);
        r.onsuccess = () => ok(r.result === undefined ? null : r.result);
        r.onerror = () => ok(null);
      } catch (错) { ok(null); }
    });
  }

  function 库键() {
    return new Promise((ok) => {
      if (!库.db) { ok([]); return; }
      try {
        const r = 库.db.transaction('kv', 'readonly').objectStore('kv').getAllKeys();
        r.onsuccess = () => ok(Array.isArray(r.result) ? r.result : []);
        r.onerror = () => ok([]);
      } catch (错) { ok([]); }
    });
  }

  function 状态包() {
    return {
      快照: 快照(true),   // 持久化带上选中，刷新后恢复；历史栈里的快照不含选中
      洋葱皮,
      投影: 投影项.名,
      视图: { 经度: 视图.经度, 纬度: 视图.纬度, 倍率: 视图.倍率 },
    };
  }

  async function 保存内部() {
    if (恢复中 || 自动修复中) return;
    if (!库.db) await 开库();
    clearTimeout(库.定时);
    const 落盘 = () => {
      // 套索/橡皮拖动期间不要做快照落盘：大地图的一次 快照(true) 是同步全量序列化，
      // 若刚好在拖到一半时触发，会突然抢走主线程造成一次明显卡顿。手势结束后再落盘。
      if (面拖拽 || (工具 === '擦除' && 擦按下)) {
        库.定时 = setTimeout(落盘, 300);
        return;
      }
      const t0 = performance.now();
      const 包 = 状态包();
      const t1 = performance.now();
      const 写 = 库写('状态', 包);
      const t2 = performance.now();
      const 记 = {
        排队: +(t0 - 库.排时).toFixed(1),
        快照: +(t1 - t0).toFixed(1),
        写调用: +(t2 - t1).toFixed(1),
        写完成: null,
      };
      window.__保存性能 = 记;
      if (探针 && Array.isArray(探针.保存)) {
        探针.保存.push({ 时: new Date().toISOString(), ...记, 待办: 待办快照() });
        if (探针.保存.length > 100) 探针.保存.shift();
      }
      写.then(() => { 记.写完成 = +(performance.now() - t2).toFixed(1); });
    };
    库.排时 = performance.now();
    库.定时 = setTimeout(落盘, 300);
  }

  // 清除画布这种“确认后立刻消失”的动作不能等 300ms 防抖，
  // 否则在计时器落盘前刷新，旧内容会被读回来。
  async function 立即保存() {
    if (!库.db) await 开库();
    clearTimeout(库.定时);
    库.定时 = 0;
    await 库写('状态', 状态包());
  }

  async function 读取缓存() {
    await 开库();
    let 栈 = await 库读('底图栈');
    // 旧版本启动时空写过 底图栈；图片 blob 一般还在。重建栈，至少先把底图找回来。
    if (!Array.isArray(栈) || !栈.length) {
      const 键们 = await 库键();
      const 复 = [];
      for (const 键 of 键们) {
        if (typeof 键 !== 'string' || !键.startsWith('底图:')) continue;
        const 图 = await 库读(键);
        if (图 instanceof Blob) 复.push({ id: 键.slice(3), 名: '恢复底图 ' + (复.length + 1), 透明: 0.7, 明度: 1, 可见: true });
      }
      if (复.length) {
        栈 = 复;
        await 库写('底图栈', 栈);
        console.warn('底图栈缺失，已从图片数据恢复', 复.length, '张');
      }
    }
    const 状 = await 库读('状态');
    if (状 && 状.快照) {
      if (状.洋葱皮) 洋葱皮 = true;
      if (状.投影) {
        const i = 投影表.findIndex((p) => p.名 === 状.投影);
        if (i >= 0) { 投影项 = 投影表[i]; 投影选择.value = 状.投影; }
      }
      if (状.视图) Object.assign(视图, 状.视图);
      // 缩放是临时视图状态，不跨刷新恢复；否则上次放大到 84 倍会变成默认值
      视图.倍率 = 1;
      // 地球仪的姿态存在 视图.经度/纬度 里；启动时要把四元数按它恢复，
      // 否则建投影仍用初始四元数，画面会回到本初子午线正对镜头。
      if (投影项.球) 设球中心(视图.经度, 视图.纬度);
      恢复快照(状.快照, true);
      await 补图层图();
      // 启动恢复换了投影/视图，旧平面缓存不能带进新状态。
      清平面缓存();
      建投影(); 同步倍率框(); 画(); 刷诊断();
    }
    if (Array.isArray(栈) && 栈.length && window.底图) {
      window.底图.初始化(底图画布);
      let 末 = null;
      for (const it of 栈) {
        // 单张失败不能中断整轮恢复，否则后面的底图全丢、图层列表也不刷新
        try {
          const 图 = await 库读('底图:' + it.id);
          if (!(图 instanceof Blob)) { console.warn('底图恢复：缺少图片数据', it.id); continue; }
          const nid = window.底图.新建(it.名, it.id);   // 复用原 id，blob 键才对得上
          await window.底图.设图(图, nid);
          let 透明度 = isFinite(it.透明) ? it.透明 : 0.7;
          if (it.可见 !== false && 透明度 <= 0.001) 透明度 = 0.7;   // 旧版本隐藏底图时写坏的 0
          window.底图.设透明度(透明度, nid);
          window.底图.设明度(isFinite(it.明度) ? it.明度 : 1, nid);
          window.底图.设可见(it.可见 !== false, nid);
          末 = nid;
        } catch (err) {
          console.error('底图恢复失败', it.id, err);
        }
      }
      if (末) window.底图.选取(末);
      刷图层列表();
      画();   // 图片解码是异步的，恢复完必须重绘，否则画面停在上一次的空帧
    } else {
      const 图 = await 库读('底图');
      if (图 instanceof Blob) { await 载入底图源(图); 刷空态(); }
    }
    适配();
    重置历史();
    保存();
  }

  /* ── 悬停提示：所有带 data-提示 的元素共用一个小气泡 ── */
  const 提示泡 = document.getElementById('提示');
  function 显提示(文, x, y) {
    if (!提示泡 || !文) return;
    提示泡.textContent = 文;
    提示泡.hidden = false;
    const b = 提示泡.getBoundingClientRect();
    let 左 = x + 12, 上 = y + 16;
    if (左 + b.width > innerWidth - 8) 左 = innerWidth - b.width - 8;
    if (上 + b.height > innerHeight - 8) 上 = y - b.height - 10;
    提示泡.style.left = Math.max(8, 左) + 'px';
    提示泡.style.top = Math.max(8, 上) + 'px';
  }
  function 藏提示() { if (提示泡) 提示泡.hidden = true; }

  /* ── 调色板（改线的颜色）──────────────────────────── */
  const 调色板 = document.getElementById('调色板');
  const 色题 = document.getElementById('色题');
  const 面名行 = document.getElementById('面名行');
  const 面名标签 = document.getElementById('面名标签');
  const 面名输入 = document.getElementById('面名');
  const 色盘 = document.getElementById('色盘');
  const 色值框 = document.getElementById('色值');
  const 色新块 = document.getElementById('色新');
  const 色旧块 = document.getElementById('色旧');
  const 色记区 = document.getElementById('色记');
  const 色定钮 = document.getElementById('色定');
  const 色消钮 = document.getElementById('色消');
  const 色关钮 = document.getElementById('色关');
  const 色存钮 = document.getElementById('色存');
  let 色链 = null, 色类 = '环', 色号 = -1, 旧色 = '#3a342a';
  let 色H = 0, 色S = 0, 色V = 0, 盘拖 = null;
  const 盘 = { 心: 124, 外: 118, 内: 96, 三角: 86 };

  function hsv2rgb(h, s, v) {
    h = ((h % 360) + 360) % 360;
    const c = v * s, x = c * (1 - Math.abs((h / 60) % 2 - 1)), m = v - c;
    let r = 0, g = 0, b = 0;
    if (h < 60) { r = c; g = x; }
    else if (h < 120) { r = x; g = c; }
    else if (h < 180) { g = c; b = x; }
    else if (h < 240) { g = x; b = c; }
    else if (h < 300) { r = x; b = c; }
    else { r = c; b = x; }
    return [Math.round((r + m) * 255), Math.round((g + m) * 255), Math.round((b + m) * 255)];
  }

  function rgb2hsv(rgb) {
    const r = rgb[0] / 255, g = rgb[1] / 255, b = rgb[2] / 255;
    const 大 = Math.max(r, g, b), 小 = Math.min(r, g, b), 差 = 大 - 小;
    let h = 0;
    if (差 > 1e-9) {
      if (大 === r) h = ((g - b) / 差) % 6;
      else if (大 === g) h = (b - r) / 差 + 2;
      else h = (r - g) / 差 + 4;
      h *= 60; if (h < 0) h += 360;
    }
    return [h, 大 ? 差 / 大 : 0, 大];
  }

  function 十六进制到rgb(文) {
    let s = String(文 || '').trim().replace('#', '');
    if (s.length === 3) s = s.split('').map((c) => c + c).join('');
    if (!/^[0-9a-fA-F]{6}$/.test(s)) return null;
    return [parseInt(s.slice(0, 2), 16), parseInt(s.slice(2, 4), 16), parseInt(s.slice(4, 6), 16)];
  }

  function rgb到十六进制(rgb) {
    return '#' + rgb.map((v) => Math.max(0, Math.min(255, Math.round(v))).toString(16).padStart(2, '0')).join('');
  }

  function 取色态() { return rgb到十六进制(hsv2rgb(色H, 色S, 色V)); }

  function 设色态(文) {
    const rgb = 十六进制到rgb(文);
    if (!rgb) return false;
    const v = rgb2hsv(rgb);
    色H = v[0]; 色S = v[1]; 色V = v[2];
    return true;
  }

  function 三角点() {
    const cx = 盘.心, cy = 盘.心, r = 盘.三角, a = 色H * D2R;
    return [
      [cx + r * Math.cos(a), cy + r * Math.sin(a)],
      [cx + r * Math.cos(a + 2 * Math.PI / 3), cy + r * Math.sin(a + 2 * Math.PI / 3)],
      [cx + r * Math.cos(a + 4 * Math.PI / 3), cy + r * Math.sin(a + 4 * Math.PI / 3)],
    ];
  }

  function 重心(p, a, b, c) {
    const d = (b[1] - c[1]) * (a[0] - c[0]) + (c[0] - b[0]) * (a[1] - c[1]);
    if (Math.abs(d) < 1e-9) return null;
    const u = ((b[1] - c[1]) * (p[0] - c[0]) + (c[0] - b[0]) * (p[1] - c[1])) / d;
    const v = ((c[1] - a[1]) * (p[0] - c[0]) + (a[0] - c[0]) * (p[1] - c[1])) / d;
    return [u, v, 1 - u - v];
  }

  function 画盘() {
    if (!色盘) return;
    const 倍 = 2;   // 固定 2 倍缓冲再缩回 248，等于超采样，dpr=1 的屏上也不出锯齿
    const W = Math.round(248 * 倍);
    if (色盘.width !== W) { 色盘.width = W; 色盘.height = W; }
    色盘.style.width = '248px';
    色盘.style.height = '248px';
    const ctx = 色盘.getContext('2d');
    ctx.setTransform(1, 0, 0, 1, 0, 0);
    ctx.clearRect(0, 0, W, W);
    const 心 = W / 2, 外 = 118 * W / 248, 内 = 96 * W / 248;
    const img = ctx.createImageData(W, W);
    const d = img.data;
    // 色相环逐像素画：角度决定色相，内外边缘按到边距离做 1px 羽化，不再用圆弧拼
    for (let y = 0; y < W; y++) {
      const dy = y + 0.5 - 心;
      for (let x = 0; x < W; x++) {
        const dx = x + 0.5 - 心;
        const 距 = Math.hypot(dx, dy);
        const 覆 = Math.min(1, Math.max(0, Math.min(距 - 内, 外 - 距) + 0.5));
        if (覆 <= 0) continue;
        const h = (Math.atan2(dy, dx) * R2D + 360) % 360;
        const 色 = hsv2rgb(h, 1, 1);
        const i = (y * W + x) * 4;
        d[i] = 色[0]; d[i + 1] = 色[1]; d[i + 2] = 色[2];
        d[i + 3] = Math.round(覆 * 255);
      }
    }
    ctx.putImageData(img, 0, 0);
    // 三角：逐像素按重心权重混合 纯色相 / 白 / 黑
    const 点 = 三角点().map((p) => [p[0] * 倍, p[1] * 倍]);
    const 纯 = hsv2rgb(色H, 1, 1);
    const 左 = Math.max(0, Math.floor(Math.min(点[0][0], 点[1][0], 点[2][0])));
    const 右 = Math.min(W - 1, Math.ceil(Math.max(点[0][0], 点[1][0], 点[2][0])));
    const 上 = Math.max(0, Math.floor(Math.min(点[0][1], 点[1][1], 点[2][1])));
    const 下 = Math.min(W - 1, Math.ceil(Math.max(点[0][1], 点[1][1], 点[2][1])));
    const 宽 = 右 - 左 + 1, 高 = 下 - 上 + 1;
    if (宽 > 0 && 高 > 0) {
      const img2 = ctx.getImageData(左, 上, 宽, 高);
      const dd = img2.data;
      for (let y = 上; y <= 下; y++) {
        for (let x = 左; x <= 右; x++) {
          const w = 重心([x + 0.5, y + 0.5], 点[0], 点[1], 点[2]);
          if (!w || w[0] < -0.0015 || w[1] < -0.0015 || w[2] < -0.0015) continue;
          const u = Math.max(0, w[0]), v = Math.max(0, w[1]);
          const i = ((y - 上) * 宽 + (x - 左)) * 4;
          dd[i] = Math.round(u * 纯[0] + v * 255);
          dd[i + 1] = Math.round(u * 纯[1] + v * 255);
          dd[i + 2] = Math.round(u * 纯[2] + v * 255);
          dd[i + 3] = 255;
        }
      }
      ctx.putImageData(img2, 左, 上);
    }
    ctx.beginPath();
    ctx.moveTo(点[0][0], 点[0][1]);
    ctx.lineTo(点[1][0], 点[1][1]);
    ctx.lineTo(点[2][0], 点[2][1]);
    ctx.closePath();
    ctx.strokeStyle = 'rgba(250, 246, 238, 0.65)';
    ctx.lineWidth = 倍;
    ctx.stroke();
    const 中 = (外 + 内) / 2;
    const 角 = 色H * D2R;
    ctx.beginPath();
    ctx.arc(心 + Math.cos(角) * 中, 心 + Math.sin(角) * 中, 4.5 * 倍, 0, Math.PI * 2);
    ctx.fillStyle = 'hsl(' + 色H + ', 100%, 50%)';
    ctx.fill();
    ctx.strokeStyle = '#fff';
    ctx.lineWidth = 2 * 倍;
    ctx.stroke();
    const u = 色S * 色V, v = (1 - 色S) * 色V, t = 1 - 色V;
    const px = u * 点[0][0] + v * 点[1][0] + t * 点[2][0];
    const py = u * 点[0][1] + v * 点[1][1] + t * 点[2][1];
    ctx.beginPath();
    ctx.arc(px, py, 4.5 * 倍, 0, Math.PI * 2);
    ctx.fillStyle = 取色态();
    ctx.fill();
    ctx.strokeStyle = '#fff';
    ctx.lineWidth = 2 * 倍;
    ctx.stroke();
  }

  function 同步色界面() {
    const 色 = 取色态();
    if (色值框) 色值框.value = 色;
    if (色新块) 色新块.style.background = 色;
    if (色旧块) 色旧块.style.background = 旧色;
  }

  const 记色键 = 'awuwa-map-记忆色';
  let 记忆色 = [];
  try { 记忆色 = JSON.parse(localStorage.getItem(记色键) || '[]'); } catch (错) { 记忆色 = []; }
  if (!Array.isArray(记忆色) || !记忆色.length) 记忆色 = ['#3a342a', '#9a2f29', '#b5533b', '#756c5d', '#2f5d9a', '#3f7a4f'];

  function 存记忆色() { try { localStorage.setItem(记色键, JSON.stringify(记忆色)); } catch (错) { /* 忽略 */ } }

  function 刷记忆色() {
    if (!色记区) return;
    色记区.innerHTML = '';
    for (const 色 of 记忆色) {
      const b = document.createElement('button');
      b.type = 'button';
      b.style.background = 色;
      b.title = 色 + '（右键删除）';
      b.addEventListener('click', () => { 设色态(色); 同步色界面(); 画盘(); });
      b.addEventListener('contextmenu', (ev) => {
        ev.preventDefault();
        记忆色 = 记忆色.filter((x) => x !== 色);
        存记忆色(); 刷记忆色();
      });
      色记区.appendChild(b);
    }
  }

  function 链色查询(链) {
    if (!模型) return null;
    let 类 = '环', i = 模型.环.indexOf(链);
    if (i < 0) { 类 = '开线'; i = 模型.开线.indexOf(链); }
    if (i < 0) return null;
    return { 类, 号: i, 色: (模型.级色 && 模型.级色[类] && 模型.级色[类][i]) || '#3a342a' };
  }

  let 色目标层 = null;
  let 色待建 = false;

  function 开调色板(链) {
    色目标层 = null; 色待建 = false;
    const 查 = 链色查询(链);
    if (!查) return false;
    色链 = 链; 色类 = 查.类; 色号 = 查.号; 旧色 = 查.色;
    设面名模式(false);
    设标题('线的颜色');
    调色板.setAttribute('aria-label', '改变线的颜色');
    设色态(旧色); 同步色界面(); 刷记忆色(); 画盘();
    调色板.hidden = false;
    return true;
  }

  function 设标题(文) { if (色题) 色题.textContent = 文; }

  function 设面名模式(开, 初值 = '', 类型 = '面') {
    const 线 = 类型 === '线';
    if (色题) 色题.hidden = !!开;
    if (面名行) 面名行.hidden = !开;
    if (面名标签) 面名标签.textContent = 线 ? '线：' : '面：';
    if (面名输入) {
      面名输入.placeholder = 线 ? '线名' : '面名';
      if (开) 面名输入.value = 初值 || '';
    }
  }

  function 开面色板(层) {
    if (!层 || !层.模型) return false;
    色目标层 = 层; 色链 = null; 色号 = -1; 色待建 = false;
    旧色 = 层.模型.填充 || '#c0392b';
    设面名模式(false);
    设色态(旧色); 设标题('面的颜色');
    调色板.setAttribute('aria-label', '改变面的颜色');
    同步色界面(); 刷记忆色(); 画盘();
    调色板.hidden = false;
    return true;
  }

  function 关调色板() {
    if (调色板) 调色板.hidden = true;
    设面名模式(false);
    色目标层 = null;
    色链 = null; 色号 = -1; 盘拖 = null; 色待建 = false;
  }

  // 临时遮罩的选色入口：确认后才把遮罩变成新面层。
  // 标题位置改成「面：」+ 输入框，用来给新面层和地名层取名。
  function 开面遮罩色板() {
    if (!面遮罩们.length) return false;
    色目标层 = null; 色链 = null; 色号 = -1; 色待建 = '面';
    旧色 = 面上次色;
    设面名模式(true);
    设标题('面的颜色');
    调色板.setAttribute('aria-label', '面的名称与颜色');
    设色态(旧色);
    同步色界面(); 刷记忆色(); 画盘();
    调色板.hidden = false;
    requestAnimationFrame(() => {
      if (!调色板.hidden && 色待建 === '面' && 面名输入) {
        面名输入.focus();
        面名输入.select();
      }
    });
    return true;
  }

  色值框.addEventListener('change', () => {
    if (设色态(色值框.value)) { 同步色界面(); 画盘(); }
    else 色值框.value = 取色态();
  });

  function 盘坐标(e) {
    const b = 色盘.getBoundingClientRect();
    return [(e.clientX - b.left) * 248 / b.width, (e.clientY - b.top) * 248 / b.height];
  }

  function 更新盘(e) {
    const p = 盘坐标(e);
    if (盘拖 === '环') {
      色H = (Math.atan2(p[1] - 盘.心, p[0] - 盘.心) * R2D + 360) % 360;
    } else if (盘拖 === '三角') {
      const 点 = 三角点();
      const w = 重心(p, 点[0], 点[1], 点[2]);
      if (w) {
        const 和 = w[0] + w[1];
        if (和 > 1e-6) { 色V = Math.max(0, Math.min(1, 和)); 色S = Math.max(0, Math.min(1, w[0] / 和)); }
      }
    }
    同步色界面(); 画盘();
  }

  色盘.addEventListener('pointerdown', (e) => {
    const p = 盘坐标(e);
    const d = Math.hypot(p[0] - 盘.心, p[1] - 盘.心);
    if (d <= 盘.外 && d >= 盘.内) 盘拖 = '环';
    else {
      const w = 重心(p, 三角点()[0], 三角点()[1], 三角点()[2]);
      if (!w || Math.min(w[0], w[1], w[2]) < -0.002) return;
      盘拖 = '三角';
    }
    try { 色盘.setPointerCapture(e.pointerId); } catch (错) { /* 合成事件 */ }
    更新盘(e);
    e.preventDefault();
  });
  色盘.addEventListener('pointermove', (e) => { if (盘拖) { 更新盘(e); e.preventDefault(); } });
  色盘.addEventListener('pointerup', () => { 盘拖 = null; });
  色盘.addEventListener('pointercancel', () => { 盘拖 = null; });

  if (色存钮) 色存钮.addEventListener('click', () => {
    const 色 = 取色态();
    记忆色 = [色].concat(记忆色.filter((x) => x !== 色)).slice(0, 16);
    存记忆色(); 刷记忆色();
  });

  if (面名输入) 面名输入.addEventListener('keydown', (e) => {
    if (e.key === 'Enter' && !e.isComposing && (色待建 === '面' || 色待建 === '线') && 色定钮) {
      e.preventDefault();
      色定钮.click();
    }
  });

  if (色定钮) 色定钮.addEventListener('click', () => {
    if (色待建 === '面') {
      const 面名 = 面名输入 ? String(面名输入.value || '').trim() : '';
      提交面遮罩(取色态(), 面名);
    } else if (色待建 === '线') {
      const 线名 = 面名输入 ? String(面名输入.value || '').trim() : '';
      提交线遮罩(取色态(), 线名);
    } else if (色目标层 && 色目标层.模型) {
      色目标层.模型.填充 = 取色态();
      记历史(); 画();
    } else if (模型 && 色号 >= 0) {
      模型.级色 = 模型.级色 || { 环: [], 开线: [] };
      模型.级色[色类][色号] = 取色态();
      记历史(); 画();
    }
    关调色板();
  });
  if (色消钮) 色消钮.addEventListener('click', 关调色板);
  if (色关钮) 色关钮.addEventListener('click', 关调色板);

  if (调色板) 调色板.addEventListener('pointerdown', (e) => e.stopPropagation());
  document.addEventListener('pointerdown', (e) => {
    if (调色板 && !调色板.hidden && !调色板.contains(e.target)) 关调色板();
  }, true);

  /* ── 帮助 / 快捷键 ── */
  const 帮助钮 = document.getElementById('帮助钮');
  const 帮助浮窗 = document.getElementById('帮助浮窗');
  const 帮助框 = 帮助浮窗 ? 帮助浮窗.querySelector('.帮助框') : null;
  const 帮助列表 = document.getElementById('帮助列表');
  const 帮助状态 = document.getElementById('帮助状态');
  const 帮助关钮 = document.getElementById('帮助关');
  const 帮助取消钮 = document.getElementById('帮助取消');
  const 帮助确定钮 = document.getElementById('帮助确定');
  const 帮助重置钮 = document.getElementById('帮助重置');
  const 固定帮助行 = [
    { 名: '打开帮助', 键们: ['?'] },
    { 名: '平移（按住）', 键们: ['Space'] },
    { 名: '关闭 / 取消', 键们: ['Esc'] },
    { 名: '选中对象微调', 键们: ['↑↓←→', 'W/S', 'A/D', 'J/K'] },
    { 名: '未选中时视图', 键们: ['W/S', 'A/D'] },
    { 名: '精细调整 / 吸附', 键们: ['Shift'] },
  ];

  function 帮助组(名) {
    const h = document.createElement('div');
    h.className = '帮助组题';
    h.textContent = 名;
    帮助列表.append(h);
  }

  function 画帮助列表() {
    if (!帮助列表) return;
    帮助列表.innerHTML = '';
    for (const 组 of ['工具', '面板', '编辑', '橡皮']) {
      const 动作们 = 快捷动作表.filter((a) => a.组 === 组);
      if (!动作们.length) continue;
      帮助组(组);
      for (const a of 动作们) {
        const 行 = document.createElement('div');
        行.className = '帮助行';
        const 名 = document.createElement('span');
        名.className = '帮助名';
        名.textContent = a.名;
        const 键们 = document.createElement('div');
        键们.className = '帮助键们';
        const 绑们 = 快捷键草稿 && 快捷键草稿[a.键] ? 快捷键草稿[a.键] : [];
        for (let i = 0; i < 绑们.length; i++) {
          const 键 = document.createElement('button');
          键.type = 'button';
          键.className = '帮助键';
          const 录制中 = 快捷键录制 && 快捷键录制.动作 === a.键 && 快捷键录制.序号 === i;
          键.textContent = 录制中 ? '按新键…' : 绑们[i];
          键.setAttribute('aria-label', a.名 + '：' + 绑们[i] + '（点击修改）');
          if (录制中) 键.classList.add('录制中');
          键.addEventListener('click', () => 开始录制(a.键, i));
          键们.append(键);
        }
        行.append(名, 键们);
        帮助列表.append(行);
      }
    }
    帮助组('固定（不可改）');
    for (const 项 of 固定帮助行) {
      const 行 = document.createElement('div');
      行.className = '帮助行';
      const 名 = document.createElement('span');
      名.className = '帮助名';
      名.textContent = 项.名;
      const 键们 = document.createElement('div');
      键们.className = '帮助键们';
      for (const 绑 of 项.键们) {
        const 键 = document.createElement('span');
        键.className = '帮助键 固定';
        键.textContent = 绑;
        键们.append(键);
      }
      行.append(名, 键们);
      帮助列表.append(行);
    }
  }

  function 开始录制(动作, 序号) {
    if (!快捷键草稿 || !快捷键草稿[动作]) return;
    快捷键录制 = { 动作, 序号 };
    if (帮助状态) 帮助状态.textContent = '请按新的按键…（Esc 取消）';
    画帮助列表();
  }

  function 取消录制(提示 = '已取消录制') {
    快捷键录制 = null;
    if (帮助状态) 帮助状态.textContent = 提示;
    画帮助列表();
  }

  function 开帮助() {
    if (!帮助浮窗) return;
    开浮窗(false); 关调色板(); 关配色浮窗();
    关层右键(); 关组右键();
    快捷键草稿 = {};
    for (const a of 快捷动作表) 快捷键草稿[a.键] = (快捷键表[a.键] || []).slice();
    快捷键录制 = null;
    if (帮助状态) 帮助状态.textContent = '';
    空格按下 = false; 拖拽 = null; 上次Shift = false; 更新光标();
    画帮助列表();
    帮助浮窗.hidden = false;
    if (帮助钮) 帮助钮.setAttribute('aria-expanded', 'true');
    requestAnimationFrame(() => { if (帮助框) 帮助框.focus(); });
  }

  function 关帮助() {
    if (!帮助浮窗 || 帮助浮窗.hidden) return;
    快捷键录制 = null;
    快捷键草稿 = null;
    帮助浮窗.hidden = true;
    if (帮助钮) 帮助钮.setAttribute('aria-expanded', 'false');
    if (帮助状态) 帮助状态.textContent = '';
    if (帮助钮) { try { 帮助钮.focus(); } catch (错) {} }
  }

  function 保存帮助() {
    if (!快捷键草稿) return;
    const 新表 = {};
    const 占用 = new Map();
    for (const a of 快捷动作表) {
      const 绑们 = 快捷键草稿[a.键] || [];
      if (!绑们.length) {
        if (帮助状态) 帮助状态.textContent = '「' + a.名 + '」还没有快捷键';
        return;
      }
      for (const 绑 of 绑们) {
        if (占用.has(绑)) {
          if (帮助状态) 帮助状态.textContent = '「' + 绑 + '」同时分配给了「' + 占用.get(绑) + '」和「' + a.名 + '」';
          return;
        }
        占用.set(绑, a.名);
      }
      新表[a.键] = 绑们.slice();
    }
    快捷键表 = 新表;
    try { localStorage.setItem(快捷存储键, JSON.stringify(新表)); } catch (错) { /* 隐私模式只本次生效 */ }
    关帮助();
  }

  if (帮助钮) 帮助钮.addEventListener('click', (e) => {
    e.stopPropagation();
    if (!帮助浮窗) return;
    if (帮助浮窗.hidden) 开帮助(); else 关帮助();
  });
  if (帮助关钮) 帮助关钮.addEventListener('click', 关帮助);
  if (帮助取消钮) 帮助取消钮.addEventListener('click', 关帮助);
  if (帮助确定钮) 帮助确定钮.addEventListener('click', 保存帮助);
  if (帮助重置钮) 帮助重置钮.addEventListener('click', () => {
    快捷键录制 = null;
    快捷键草稿 = 默认快捷表();
    if (帮助状态) 帮助状态.textContent = '已恢复默认，点「确认」保存';
    画帮助列表();
  });
  if (帮助浮窗) {
    帮助浮窗.addEventListener('click', (e) => {
      if (e.target === 帮助浮窗) 关帮助();
    });
  }

  // 录制时由这个捕获监听独占键盘，避免触发画布快捷键。
  window.addEventListener('keydown', (e) => {
    if (!帮助浮窗 || 帮助浮窗.hidden) return;
    if (!快捷键录制) {
      if (e.key === 'Escape') {
        e.preventDefault();
        e.stopImmediatePropagation();
        关帮助();
      }
      return;
    }
    e.preventDefault();
    e.stopImmediatePropagation();
    if (e.key === 'Escape') { 取消录制(); return; }
    if (e.isComposing) return;
    const 绑 = 快捷事件名(e);
    if (!绑) return;
    if (!快捷键可用(绑)) {
      if (帮助状态) 帮助状态.textContent = '「' + 绑 + '」用于视图或系统，请换一个';
      画帮助列表();
      return;
    }
    const 占用 = 快捷键冲突(绑, 快捷键录制.动作, 快捷键录制.序号);
    if (占用) {
      if (帮助状态) 帮助状态.textContent = '「' + 绑 + '」已被「' + 占用 + '」使用，请换一个';
      画帮助列表();
      return;
    }
    快捷键草稿[快捷键录制.动作][快捷键录制.序号] = 绑;
    快捷键录制 = null;
    if (帮助状态) 帮助状态.textContent = '已设为 ' + 绑;
    画帮助列表();
  }, true);

  /* ── 全局设定 ── */
  const 设置钮 = document.getElementById('设置钮');
  const 设置浮窗 = document.getElementById('设置浮窗');
  const 设置框 = 设置浮窗 ? 设置浮窗.querySelector('.设置框') : null;
  const 设置关钮 = document.getElementById('设置关');
  const 设置完成钮 = document.getElementById('设置完成');
  const 设置状态 = document.getElementById('设置状态');
  const 设置半径输入 = document.getElementById('设置半径');
  const 设置子午线输入 = document.getElementById('设置子午线');
  const 设置吸附输入 = document.getElementById('设置吸附');
  const 设置字号输入 = document.getElementById('设置字号');
  const 设置网层选择 = document.getElementById('设置网层');
  const 设置显示区 = document.getElementById('设置显示');
  const 设置显示勾们 = 设置显示区 ? [...设置显示区.querySelectorAll('input[data-数值]')] : [];

  function 吸附文本(v) {
    const n = Math.round(Number(v) * 10) / 10;
    return (Number.isInteger(n) ? String(n) : n.toFixed(1)) + 'px';
  }

  function 同步设置控件() {
    if (设置半径输入) 设置半径输入.value = 全局设定.半径;
    if (设置子午线输入) 设置子午线输入.value = 全局设定.本初子午线偏移;
    if (设置吸附输入) 设置吸附输入.value = 全局设定.吸附;
    if (设置字号输入) 设置字号输入.value = 全局设定.字号;
    if (设置网层选择) 设置网层选择.value = 全局设定.网层;
    for (const cb of 设置显示勾们) cb.checked = !!全局设定.显示[cb.dataset.数值];
  }

  function 应用显示设置() {
    const 显 = 全局设定.显示;
    for (const [id, 键] of [['经度参', '对象中心位置'], ['纬度参', '对象中心位置'], ['缩放参', '缩放倍率'], ['吸附参', '吸附']]) {
      const el = document.getElementById(id);
      if (el) el.hidden = !显[键];
    }
    const 吸附显示 = document.getElementById('吸附');
    if (吸附显示) 吸附显示.textContent = 吸附文本(全局设定.吸附);
    刷诊断();
  }

  function 应用全局设定() {
    容差像素 = 全局设定.吸附;
    同步设置控件();
    应用显示设置();
  }

  function 开设置() {
    if (!设置浮窗) return;
    开浮窗(false); 关调色板(); 关配色浮窗();
    关层右键(); 关组右键();
    同步设置控件();
    if (设置状态) 设置状态.textContent = '';
    设置浮窗.hidden = false;
    if (设置钮) 设置钮.setAttribute('aria-expanded', 'true');
    空格按下 = false; 拖拽 = null; 上次Shift = false; 更新光标();
    requestAnimationFrame(() => { if (设置框) 设置框.focus(); });
  }

  function 关设置() {
    if (!设置浮窗 || 设置浮窗.hidden) return;
    // 输入框还没失焦就点「完成」/Esc 时，也把当前值提交/回退。
    if (设置半径输入) 设置半径输入.dispatchEvent(new Event('change'));
    if (设置子午线输入) 设置子午线输入.dispatchEvent(new Event('change'));
    if (设置吸附输入) 设置吸附输入.dispatchEvent(new Event('change'));
    if (设置字号输入) 设置字号输入.dispatchEvent(new Event('change'));
    if (设置网层选择) 设置网层选择.dispatchEvent(new Event('change'));
    设置浮窗.hidden = true;
    if (设置钮) 设置钮.setAttribute('aria-expanded', 'false');
    if (设置钮) { try { 设置钮.focus(); } catch (错) {} }
  }

  if (设置钮) 设置钮.addEventListener('click', (e) => {
    e.stopPropagation();
    if (!设置浮窗) return;
    if (设置浮窗.hidden) 开设置(); else 关设置();
  });
  if (设置关钮) 设置关钮.addEventListener('click', 关设置);
  if (设置完成钮) 设置完成钮.addEventListener('click', 关设置);

  if (设置半径输入) 设置半径输入.addEventListener('change', () => {
    const v = Number(设置半径输入.value);
    if (isFinite(v) && v > 0) {
      全局设定.半径 = v;
      设置半径输入.value = v;
      保存全局设定();
      刷诊断();
      画();
      if (设置状态) 设置状态.textContent = '已保存';
    } else {
      设置半径输入.value = 全局设定.半径;
      if (设置状态) 设置状态.textContent = '半径需大于 0';
    }
  });

  if (设置子午线输入) 设置子午线输入.addEventListener('change', () => {
    const 原 = Number(设置子午线输入.value);
    if (!isFinite(原)) {
      设置子午线输入.value = 全局设定.本初子午线偏移;
      if (设置状态) 设置状态.textContent = '本初子午线偏移无效';
      return;
    }
    const v = 规范子午线偏移(原);
    全局设定.本初子午线偏移 = v;
    设置子午线输入.value = v;
    保存全局设定();
    // 不重画：画布上的几何、底图、经纬网和导出图都保持原位，
    // 只刷新显示经纬度的顶栏和诊断栏。
    同步顶栏();
    刷诊断();
    if (设置状态) 设置状态.textContent = '已保存 ' + v + '°';
  });

  if (设置吸附输入) 设置吸附输入.addEventListener('change', () => {
    let v = Number(设置吸附输入.value);
    if (isFinite(v)) v = Math.max(0.5, Math.min(50, v));
    if (!isFinite(v)) {
      设置吸附输入.value = 全局设定.吸附;
      if (设置状态) 设置状态.textContent = '吸附半径无效';
      return;
    }
    全局设定.吸附 = v;
    容差像素 = v;
    设置吸附输入.value = v;
    保存全局设定();
    const 吸附显示 = document.getElementById('吸附');
    if (吸附显示) 吸附显示.textContent = 吸附文本(v);
    if (设置状态) 设置状态.textContent = '已保存';
  });

  if (设置字号输入) 设置字号输入.addEventListener('change', () => {
    const 原 = Number(设置字号输入.value);
    if (!isFinite(原) || 原 <= 0) {
      设置字号输入.value = 全局设定.字号;
      if (设置状态) 设置状态.textContent = '字体大小需大于 0';
      return;
    }
    const v = 规范字号倍率(原);
    全局设定.字号 = v;
    设置字号输入.value = v;
    保存全局设定();
    画();
    if (设置状态) 设置状态.textContent = '已保存 ' + v + '×';
  });

  if (设置网层选择) 设置网层选择.addEventListener('change', () => {
    const v = 规范网层(设置网层选择.value);
    全局设定.网层 = v;
    设置网层选择.value = v;
    保存全局设定();
    画();
    if (设置状态) 设置状态.textContent = '已保存';
  });

  for (const cb of 设置显示勾们) {
    cb.addEventListener('change', () => {
      全局设定.显示[cb.dataset.数值] = !!cb.checked;
      保存全局设定();
      应用显示设置();
      if (设置状态) 设置状态.textContent = '已保存';
    });
  }

  if (设置浮窗) {
    设置浮窗.addEventListener('click', (e) => {
      if (e.target === 设置浮窗) 关设置();
    });
  }

  window.addEventListener('keydown', (e) => {
    if (!设置浮窗 || 设置浮窗.hidden) return;
    if (e.key === 'Escape') {
      e.preventDefault();
      e.stopImmediatePropagation();
      关设置();
    }
  }, true);

  document.addEventListener('pointerover', (e) => {
    const 主 = e.target.closest && e.target.closest('[data-提示]');
    if (主) 显提示(主.getAttribute('data-提示'), e.clientX, e.clientY);
  });
  document.addEventListener('pointerout', (e) => {
    const 主 = e.target.closest && e.target.closest('[data-提示]');
    if (主) 藏提示();
  });
  document.addEventListener('pointerdown', 藏提示, true);
  window.addEventListener('scroll', 藏提示, true);

  /* ── 面板交互 ── */

  // 面板底边贴住底栏上沿：按底栏实际高度写 CSS 变量，窗口改动时重算
  const 底栏 = document.querySelector('.诊断') || document.getElementById('诊断');
  function 量底栏() {
    const 高 = 底栏 ? 底栏.getBoundingClientRect().height : 26;
    document.documentElement.style.setProperty('--底栏高', 高 + 'px');
  }
  量底栏();
  window.addEventListener('resize', 量底栏);
  if (window.ResizeObserver && 底栏) new ResizeObserver(量底栏).observe(底栏);

  if (图层钮) 图层钮.addEventListener('click', () => 开图层面板(图层面板.hidden));
  if (绘图钮) 绘图钮.addEventListener('click', (e) => { e.stopPropagation(); 开绘图面板(绘图面板.hidden); });
  for (const 钮 of document.querySelectorAll('.绘具')) {
    钮.addEventListener('click', () => 设工具(钮.dataset.工具));
  }
  // 面板只允许手动收起：图层钮、Esc。点画布、点别的图层都不收起。
  // 另加一道防护：面板内部的点击一律不外传。因为点图层行会立刻重绘列表，
  // 行节点在事件冒泡到 document 之前就已经脱离文档，任何「点外面就关」的
  // 判断（element.contains(e.target)）都会因此误判成「点在了外面」而误关。
  if (图层面板) 图层面板.addEventListener('click', (e) => e.stopPropagation());

  if (层新建) 层新建.addEventListener('click', () => {
    if (层搜索开) { 开层搜索(false); return; }
    const n = 下一个层号();
    图层表.push({ id: 'L' + n, 名: '图层 ' + n, 可见: true, 透明: 1, 明度: 1, 源: null, 组: null, 摆位: { ...默认摆位(), 经度: 视图.经度, 纬度: 视图.纬度 }, 模型: { 元: { 宽: 1, 高: 1, 名称: '' }, 环: [], 开线: [], 注记: [], 地名: [] } });
    设当前层(图层表[图层表.length - 1].id);
    记历史(); 刷空态();
  });
  if (层新建组) 层新建组.addEventListener('click', 新建图层组);
  if (层搜索钮) 层搜索钮.addEventListener('click', () => 开层搜索(true));
  if (层搜索框) {
    层搜索框.addEventListener('input', () => {
      层搜索词 = 层搜索框.value;
      刷图层列表();
    });
    层搜索框.addEventListener('keydown', (e) => {
      if (e.key === 'Escape') {
        e.preventDefault();
        e.stopPropagation();
        开层搜索(false);
      }
    });
  }

  // 再制底图：共享原图的 ImageBitmap/分块/GL 纹理，不再重新编码、解码、上传。
  // 名称、透明度、明度、可见各自独立；持久化仍为副本写一份 blob，重载后可独立恢复。
  async function 再制底图(id) {
    const src = (window.底图 && window.底图.项列表) ? window.底图.项列表().find((x) => x.id === id) : null;
    if (!src || !window.底图.再制) return;
    const nid = window.底图.再制(id, src.名 + ' 副本');
    if (!nid) return;
    const 源块 = window.底图.取源(id);
    window.底图.设透明度(src.透明度, nid);
    window.底图.设明度(src.明度, nid);
    window.底图.设可见(src.可见, nid);
    const ids = window.底图.项列表().map((x) => x.id);
    ids.splice(ids.indexOf(id) + 1, 0, nid);
    window.底图.排序(ids);
    window.底图.选取(nid);
    if (源块) await 库写('底图:' + nid, 源块);
    存底图栈();
    选中底图 = true; 选中底图项 = nid; 多选 = new Set([nid]); 多选锚 = nid;
    底图层.id = nid; 底图层.可见 = src.可见; 底图层.透明 = src.透明度; 底图层.明度 = src.明度;
    刷图层列表(); 画();
  }

  // 归零化：把当前弯曲烘进点坐标，生成一个 弯曲=0 的独立新层。
  // 严格保留原控制点：只做 弯点() 映射，不加密采样；弧线在点与点之间拉直。
  // 新层 经度/纬度/旋转 不变，角径按 新高/旧高 同比缩放，使 缩=角径/元.高 不变，
  // 因而每个原始点的 贴球面 经纬度不变。
  function 归零化选中() {
    if (选中底图 || 多选.size > 1) return;
    const 旧层 = 选中层;
    if (!有矢量对象(旧层) || 是图模型(旧层.模型)) return;
    const 旧模 = 旧层.模型;
    const 旧摆 = 旧层.摆位 || {};
    const 旧元 = 旧模.元 || {};
    const 扫 = Number(旧摆.弯曲) || 0;
    const 旧框 = 弯宽高(旧模);
    const 转 = (p) => {
      const q = 弯点([Number(p[0]), Number(p[1])], 扫, 旧框[0], 旧框[1]);
      return [q[0], q[1]];
    };
    const 模 = 深拷贝(旧模);
    模.环 = (旧模.环 || []).map((链) => 链.map(转));
    模.开线 = (旧模.开线 || []).map((链) => 链.map(转));
    模.注记 = (旧模.注记 || []).map(转);
    模.地名 = (旧模.地名 || []).map((地) => ({ ...地, 点: 转(地.点) }));
    let x0 = Infinity, y0 = Infinity, x1 = -Infinity, y1 = -Infinity;
    const 看 = (p) => {
      const x = Number(p[0]), y = Number(p[1]);
      if (!isFinite(x) || !isFinite(y)) return;
      if (x < x0) x0 = x; if (x > x1) x1 = x;
      if (y < y0) y0 = y; if (y > y1) y1 = y;
    };
    for (const 链 of 模.环.concat(模.开线)) for (const p of 链) 看(p);
    for (const p of 模.注记) 看(p);
    for (const 地 of (模.地名 || [])) if (地 && 地.点) 看(地.点);
    if (!isFinite(x0)) return;
    const 宽 = x1 - x0, 高 = y1 - y0;
    const 模元 = 模.元 || (模.元 = {});
    const 新宽 = 宽 > 1e-9 ? 宽 : Number(旧元.宽);
    const 新高 = 高 > 1e-9 ? 高 : Number(旧元.高);
    if (!(新宽 > 1e-9) || !(新高 > 1e-9)) return;
    const 旧高 = Number(旧元.高), 旧角径 = Number(旧摆.角径);
    const 新摆 = JSON.parse(JSON.stringify(旧摆));
    新摆.弯曲 = 0;
    if (旧高 > 1e-9 && 旧角径 > 0) 新摆.角径 = Math.max(0.02, 旧角径 * 新高 / 旧高);
    模元.宽 = 新宽; 模元.高 = 新高;
    模元.弯宽 = 新宽; 模元.弯高 = 新高;
    delete 模元.质心;
    const n = 下一个层号();
    let 名 = 旧层.名 + ' 归零';
    if ((模.地名 || []).length) {
      const 旧解 = 解析地点名(旧层.名);
      const 新文 = 旧解.文 + ' 归零';
      名 = 地点图层名(新文, 旧解.号);
      for (const 地 of 模.地名) { 地.文 = 新文; 地.号 = 旧解.号; }
    }
    模元.名称 = 名;
    const 新层 = {
      id: 'L' + n,
      名,
      可见: 旧层.可见,
      透明: 旧层.透明,
      明度: 旧层.明度,
      面: !!旧层.面 || !!模.填充,
      源: null, 组: null,
      摆位: 新摆,
      模型: 模,
    };
    const 位 = 图层表.indexOf(旧层);
    图层表.splice(位 >= 0 ? 位 + 1 : 图层表.length, 0, 新层);
    设当前层(新层.id);
    // 设当前层 会把“角径=8”当成默认值重设；归零化必须严格保留算出的角径，
    // 否则逐点经纬度会有极小偏差。
    const 计算角径 = Number(新摆.角径);
    if (计算角径 > 0 && Math.abs(Number(参数.角径) - 计算角径) > 1e-9) {
      参数.角径 = 计算角径;
      角径框.value = Number(计算角径.toFixed(2));
      画();
    }
    记历史();
    画(); 刷图层列表(); 刷诊断();
  }

  // 再制：右键菜单里调用
  function 再制选中() {
    if (选中底图 && 选中底图项) { void 再制底图(选中底图项); return; }
    if (!选中层) return;
    // 直接深拷贝 模型，而不是重新解析 geojson：合并出来的层没有 源，
    // 按老写法再制会得到一个空层。
    const n = 下一个层号();
    const 旧地名 = 选中层.模型 && Array.isArray(选中层.模型.地名) ? 选中层.模型.地名 : [];
    let 新名 = 选中层.名 + ' 副本';
    let 地解 = null;
    if (旧地名.length) {
      const 名解 = 解析地点名(选中层.名);
      const 新文 = 名解.文 + ' 副本';
      地解 = { 文: 新文, 号: 名解.号 };
      新名 = 地点图层名(新文, 名解.号);
    }
    const 层 = {
      id: 'L' + n,
      名: 新名,
      可见: 选中层.可见,
      透明: 选中层.透明,
      明度: 选中层.明度,
      源: 选中层.源, 组: null,
      摆位: JSON.parse(JSON.stringify(选中层.摆位)),
      模型: 模型存(选中层.模型),
    };
    层.模型.元.名称 = 层.名;
    if (地解 && Array.isArray(层.模型.地名)) {
      for (const 地 of 层.模型.地名) {
        地.文 = 地解.文;
        地.号 = 地解.号;
      }
    }
    if (选中层.模型.图) 层.模型.图 = 选中层.模型.图;
    if (选中层.模型 && 源失配.has(选中层.模型)) 源失配.add(层.模型);
    图层表.push(层);
    选中底图 = false;
    设当前层(层.id);
    记历史();
    void 补图层图();
  }

  // 删层/撤销/合并后必须把 GPU 侧的缓冲和纹理一并清掉：
  // 这些缓存按 层.id 常驻，不随 图层表 的删除自动回收。
  function 清层GPU(id) {
    if (!id) return;
    for (const 模 of [window.矢量, window.面, window.图片]) {
      if (模 && 模.可用 && 模.清层) 模.清层(id);
    }
    图片网格签.delete(id);
  }

  // 删除/合并/撤销/替换工作包后，屏幕命中形状和顶点网格可能仍持有旧模型。
  // 这些是全局单例，不随 WeakMap 自动回收；不清会一直钉住整层。
  function 清命中缓存() {
    屏幕形状 = [];
    屏幕形状签 = '';
    屏幕形状脏 = true;
    顶点网格.键 = '';
    顶点网格.视键 = '';
    顶点网格.模型 = null;
    顶点网格.链表 = [];
    顶点网格.桶.clear();
    // 顶点投影缓冲只扩不缩；删掉大层后主动释放，避免旧容量一直占着。
    顶点屏.数 = 0; 顶点屏.容量 = 0;
    顶点屏.链号 = new Int32Array(0);
    顶点屏.位 = new Int32Array(0);
    顶点屏.x = new Float32Array(0);
    顶点屏.y = new Float32Array(0);
    顶点格.clear();
    重置悬停();
    更新光标();
  }

  // 清掉工具遮罩、调色板、高亮里指向已删除图层/链的引用。
  function 清理失效引用() {
    const 有效ids = new Set(图层表.map((l) => l.id));
    const 面遮罩旧长 = 面遮罩们.length;
    面遮罩们 = 面遮罩们.filter((x) => x && 有效ids.has(x.层id));
    if (面遮罩们.length !== 面遮罩旧长) 面遮罩版本++;
    线遮罩们 = 线遮罩们.filter((x) => {
      const 层 = 图层表.find((l) => l.id === x.层id);
      return !!(层 && 层.模型 && (层.模型.环.includes(x.链) || 层.模型.开线.includes(x.链)));
    });
    if (高亮层 && !有效ids.has(高亮层)) { 高亮链 = null; 高亮层 = null; }
    if (色目标层 && !有效ids.has(色目标层.id)) 关调色板();
    if (色链 && (!模型 || (!模型.环.includes(色链) && !模型.开线.includes(色链)))) 关调色板();
  }

  function 删除选中() {
    const 起 = 多选.size ? new Set(多选) : new Set([...(选中层 ? [选中层.id] : []), ...(选中底图 && 选中底图项 ? [选中底图项] : [])]);
    if (!起.size) return;
    for (const id of 起) 清层GPU(id);
    const 基们 = (window.底图 && window.底图.项列表) ? window.底图.项列表().filter((x) => 起.has(x.id)).map((x) => x.id) : [];
    const 首位 = 图层表.findIndex((l) => 起.has(l.id));
    图层表 = 图层表.filter((l) => !起.has(l.id));
    // 顺序：先摘项 → 再写栈 → 最后删图。中途刷新最多留下孤儿 blob，不会出现栈里有、图没了
    for (const id of 基们) window.底图.删除(id);
    if (基们.length) 存底图栈();
    for (const id of 基们) 库写('底图:' + id, null);
    多选 = new Set(); 多选锚 = null; 选中底图 = false; 选中底图项 = null;
    底图层.id = 'BG';
    设当前层(图层表.length ? 图层表[Math.max(0, Math.min(首位, 图层表.length - 1))].id : null);
    清命中缓存(); 清理失效引用();
    记历史(); 刷空态(); 画();
  }

  // 向下合并：把上面这层每个顶点换算成经纬，再反解到下面那层的模型坐标，
  // 合进同一层、共用下面那层的摆位。合并后只剩一个 摆位，相对位置就锁死了。
  // 多选时只合并选中的层，目标取选中层里最下面那层；不能借用「选中层下面的邻居」，
  // 否则未选中的层也会被卷进来。
  function 合并向下() {
    if (选中底图) return;
    if (多选.size > 1) { 合并选中层(); return; }
    if (!选中层) return;
    合并单层向下(选中层);
    多选 = new Set([选中层.id]);
    记历史(); 刷空态();
  }

  function 合并选中层() {
    const 选中们 = 图层表.filter((l) => 多选.has(l.id));
    if (选中们.length < 2) return;
    if (选中们.some((l) => 是图模型(l.模型))) { 错误提示('图片层不能参与合并'); return; }
    const 目标 = 选中们[0]; // 图层表 从下往上，第一个就是选中层里最下面的
    for (const 源 of 选中们) {
      if (源 !== 目标) 并入层(源, 目标);
    }
    for (let i = 图层表.length - 1; i >= 0; i--) {
      if (图层表[i] !== 目标 && 多选.has(图层表[i].id)) {
        清层GPU(图层表[i].id);
        图层表.splice(i, 1);
      }
    }
    选中底图 = false;
    多选 = new Set([目标.id]);
    设当前层(目标.id);
    清命中缓存(); 清理失效引用();
    记历史(); 刷空态();
  }

  function 合并单层向下(上) {
    if (!上) return;
    const i = 图层表.indexOf(上);
    if (i <= 0) return;
    const 下 = 图层表[i - 1];
    if (!并入层(上, 下)) return;
    清层GPU(上.id);
    图层表.splice(i, 1);
    选中底图 = false;
    设当前层(下.id);
    清命中缓存(); 清理失效引用();
  }

  // 把 上 的几何搬到 下 的模型坐标里；只改模型，不删图层、不动历史。
  function 并入层(上, 下) {
    if (!上 || !下 || 上 === 下) return false;
    if (是图模型(上.模型) || 是图模型(下.模型)) return false;
    const 上摆 = 上.摆位, 下摆 = 下.摆位;
    const 上缩 = 上摆.角径 / Math.max(1e-9, 上.模型.元.高);
    const 下缩 = 下摆.角径 / Math.max(1e-9, 下.模型.元.高);
    const 搬 = (p) => {
      const 弯 = 弯点(p, 上摆.弯曲, ...弯宽高(上.模型));
      const 经纬 = K.贴球面([弯], [上摆.经度, 上摆.纬度], 上缩, -上摆.旋转)[0];
      const 平面 = K.反贴球面(经纬, [下摆.经度, 下摆.纬度], 下缩, -下摆.旋转);
      return 反弯点(平面, 下摆.弯曲, ...弯宽高(下.模型));
    };
    const 环 = 上.模型.环.map((c) => c.map(搬));
    const 开线 = 上.模型.开线.map((c) => c.map(搬));
    const 注记 = 上.模型.注记.map(搬);
    const 地名 = (上.模型.地名 || []).map((地) => ({ ...地, 点: 搬(地.点) }));
    const 下环数 = 下.模型.环.length;
    const 下组 = 取面组(下.模型);
    const 上组 = 取面组(上.模型);
    下.模型.环.push(...环);
    下.模型.开线.push(...开线);
    下.模型.注记.push(...注记);
    下.模型.地名 = (下.模型.地名 || []).concat(地名);
    // 环号整体后移，面组也要跟着搬；否则合并后洞会指到别的环。
    下.模型.面组 = 下组.concat(上组.map((g) => ({ 外: g.外 + 下环数, 洞: (g.洞 || []).map((j) => j + 下环数) })));
    if (!下.模型.填充 && 上.模型.填充) 下.模型.填充 = 上.模型.填充;
    下.面 = 下.面 || 上.面;
    下.模型.级色 = 下.模型.级色 || { 环: [], 开线: [] };
    下.模型.级色.环.push(...上.模型.环.map((c, k) => (上.模型.级色 && 上.模型.级色.环[k]) || null));
    下.模型.级色.开线.push(...上.模型.开线.map((c, k) => (上.模型.级色 && 上.模型.级色.开线[k]) || null));
    下.源 = null;                              // 几何已合成，不再对应单个 geojson
    标几何脏(下.模型);
    return true;
  }



  // 双击改名：行在第一次单击时就被重建，dblclick 的 target 是共同祖先而不是行，
  // 所以监听放在容器上，用坐标找回当前行
  if (层列表) 层列表.addEventListener('dblclick', async (e) => {
    const 元素 = document.elementFromPoint(e.clientX, e.clientY);
    const 行 = 元素 && 元素.closest ? 元素.closest('.层行') : null;
    if (!行) return;
    const id = 行.dataset.层;
    const 基 = (window.底图 && window.底图.项列表) ? window.底图.项列表().find((x) => x.id === id) : null;
    if (基) {
      const v = await 询问弹窗({
        题: '重命名底图',
        输入: true,
        值: 基.名,
        确定: '保存',
      });
      if (!v || !v.trim()) return;
      window.底图.设名(id, v.trim()); 存底图栈(); 刷图层列表(); 画();
      return;
    }
    const 层 = 图层表.find((l) => l.id === id);
    if (!层) return;
    const v = await 询问弹窗({
      题: '重命名图层',
      输入: true,
      值: 层.名,
      确定: '保存',
    });
    if (!v || !v.trim()) return;
    应用层改名(id, v.trim());
  });

  // 图层改名统一入口：普通层只改显示名；线层改完后确保线上有一个地点层。
  function 应用层改名(id, 新名) {
    const 层 = 图层表.find((l) => l.id === id);
    const 名 = String(新名 || '').trim();
    if (!层 || !名) return false;
    const 旧名 = 层.名;
    层.名 = 名;
    if (层.模型 && 层.模型.元) 层.模型.元.名称 = 层.名;
    同步地点名(层);
    // 已有对应地点层就改名复用，没有才在线代表点新建，避免连续改名堆出一串地名。
    if (层.名 !== 旧名 && 是线模型层(层)) 确保线地点(层, 层.名, 旧名);
    刷图层列表(); 画(); 保存();
    return true;
  }

  // 右键菜单里的三项
  if (层右键) {
    层右键.addEventListener('click', (e) => {
      const 钮 = e.target.closest('[data-层做]');
      if (!钮) return;
      const 做 = 钮.dataset.层做;
      关层右键();
      if (做 === '再制') 再制选中();
      if (做 === '归零') 归零化选中();
      if (做 === '向下合并') 合并向下();
      if (做 === '导出geojson') 导出单层geojson(选中层);
      if (做 === '导出png') 打开PNG面板(当前导出选中层们());
      if (做 === '删除') 删除选中();
    });
  }

  if (组右键) {
    组右键.addEventListener('click', (e) => {
      const 钮 = e.target.closest('[data-组做]');
      if (!钮) return;
      const 做 = 钮.dataset.组做;
      const 组 = 有效组(组菜单组);
      关组右键();
      if (!组) return;
      if (做 === '解散') 解散组(组.id);
      if (做 === '全部删除') 显示组确认(组);
      if (做 === '向下合并') 合并组向下(组.id);
    });
  }

  document.addEventListener('pointerdown', (e) => {
    if (层右键 && !层右键.hidden && !层右键.contains(e.target)) 关层右键();
    if (组右键 && !组右键.hidden && !组右键.contains(e.target)) 关组右键();
  }, true);

  // 洋葱皮：工具条里的开关按钮
  if (洋葱皮钮) 洋葱皮钮.addEventListener('click', () => {
    洋葱皮 = !洋葱皮;
    刷图层列表();
    画();
    保存();
  });

  // 不透明：对当前选中的那一层（底图也算一层）生效
  if (透视滑) 透视滑.addEventListener('input', () => {
    const 值 = Number(透视滑.value) / 100;
    const 目标们 = (多选.size > 1) ? 图层表.filter((l) => 多选.has(l.id)) : [当前目标()].filter(Boolean);
    const 基们 = (多选.size > 1) ? window.底图.项列表().filter((x) => 多选.has(x.id)) : (选中底图 && 选中底图项 ? window.底图.项列表().filter((x) => x.id === 选中底图项) : []);
    const 组目标 = (选中组 && 多选.size <= 1) ? 有效组(选中组) : null;
    if (!组目标 && !目标们.length && !基们.length) return;
    if (组目标) 设组统一值(组目标, '透明', 值);
    else for (const t of 目标们) t.透明 = 值;
    for (const it of 基们) { window.底图.设透明度(值, it.id); if (it.id === 选中底图项) 底图层.透明 = 值; }
    if (基们.length) 存底图栈();
    if (透视值) 透视值.textContent = 透视滑.value + '%';
    if (选中底图) 应用底图属性();
    画();
  });
  if (透视滑) 透视滑.addEventListener('change', () => 记历史());

  // 明度：同一个滑块，底图走着色器、矢量层走颜色换算
  if (明度滑) 明度滑.addEventListener('input', () => {
    const 值 = Number(明度滑.value) / 100;
    const 目标们 = (多选.size > 1) ? 图层表.filter((l) => 多选.has(l.id)) : [当前目标()].filter(Boolean);
    const 基们 = (多选.size > 1) ? window.底图.项列表().filter((x) => 多选.has(x.id)) : (选中底图 && 选中底图项 ? window.底图.项列表().filter((x) => x.id === 选中底图项) : []);
    const 组目标 = (选中组 && 多选.size <= 1) ? 有效组(选中组) : null;
    if (!组目标 && !目标们.length && !基们.length) return;
    if (组目标) 设组统一值(组目标, '明度', 值);
    else for (const t of 目标们) t.明度 = 值;
    for (const it of 基们) { window.底图.设明度(值, it.id); if (it.id === 选中底图项) 底图层.明度 = 值; }
    if (基们.length) 存底图栈();
    if (明度值) 明度值.textContent = 明度滑.value + '%';
    if (选中底图) 应用底图属性();
    画();
  });
  if (明度滑) 明度滑.addEventListener('change', () => 记历史());

  /* ── 键盘：撤销 / 重做 / 删除 ── */

  document.addEventListener('keydown', (e) => {
    // 弹窗打开时只处理 Esc，页面快捷键、撤销、删除全部让路。
    if (弹窗开着()) {
      if (e.key === 'Escape') {
        e.preventDefault();
        关网页弹窗(null);
      }
      return;
    }
    if (帮助开着() || 设置开着() || 快捷键录制) return;
    const 焦 = document.activeElement;
    const 输入中 = 焦 && /^(INPUT|TEXTAREA|SELECT)$/.test(焦.tagName);
    // T 开关自动地形模式；地形模式内复用 L/F/E/K/Q 作为约束工具/网格键，不与普通模式冲突。
    if (!输入中 && !e.repeat && !e.ctrlKey && !e.metaKey && !e.altKey) {
      if (e.key === 't' || e.key === 'T') {
        e.preventDefault();
        地形切换();
        return;
      }
      if (地形模式) {
        const 键 = e.key.toLowerCase();
        if (键 === 'l') { e.preventDefault(); 地形设工具('线'); return; }
        if (键 === 'f') { e.preventDefault(); 地形设工具('面'); return; }
        if (键 === 'e') { e.preventDefault(); 地形设工具('擦'); return; }
        if (键 === 'k') { e.preventDefault(); 地形切换网格(); return; }
        if (键 === 'q') { e.preventDefault(); 地形取消工具(); return; }
      }
    }
    // 地形模式：只开放地形专用撤回/重做，屏蔽普通模式的绘图工具快捷键与其它编辑快捷键；
    // 空格/中键的视角拖动由各自的事件处理负责。
    if (地形模式) {
      if (匹配快捷键('撤销', e)) {
        e.preventDefault();
        if (输入中 && 焦 && 焦.blur) 焦.blur();
        地形撤销();
        return;
      }
      if (匹配快捷键('重做', e)) {
        e.preventDefault();
        if (输入中 && 焦 && 焦.blur) 焦.blur();
        地形重做();
        return;
      }
      return;
    }
    // Shift+/（问号）打开帮助；输入框里仍然正常输入问号。
    const 问号 = e.key === '?' || (e.code === 'Slash' && e.shiftKey);
    if (!输入中 && !e.repeat && !e.ctrlKey && !e.metaKey && !e.altKey && 问号) {
      e.preventDefault();
      开帮助();
      return;
    }
    // 工具与面板快捷键（输入框里不抢）
    if (!输入中 && !e.repeat) {
      const 工具动作 = 工具快捷动作.find((a) => 匹配快捷键(a.键, e));
      if (工具动作) {
        e.preventDefault();
        // 已经在「选择/移动」工具里再按快捷键 = 取消所有选中
        if (工具动作.工具 === '选择' && 工具 === '选择') 清空选中();
        else 设工具(工具动作.工具);
        return;
      }
      if (匹配快捷键('导入导出', e)) { e.preventDefault(); 开浮窗(浮窗.hidden); return; }
      if (匹配快捷键('左拨面板', e)) { e.preventDefault(); 拨面板(-1); return; }
      if (匹配快捷键('右拨面板', e)) { e.preventDefault(); 拨面板(1); return; }
    }
    if (匹配快捷键('撤销', e)) {
      e.preventDefault();
      if (输入中 && 焦 && 焦.blur) 焦.blur();
      撤销();
      return;
    }
    if (匹配快捷键('重做', e)) {
      e.preventDefault();
      if (输入中 && 焦 && 焦.blur) 焦.blur();
      重做();
      return;
    }
    if (!输入中 && 匹配快捷键('删除选中', e)) {
      if (!选中层 && !(选中底图 && 选中底图项) && !多选.size) return;
      e.preventDefault();
      删除选中();
      return;
    }
    if (e.key === 'Escape') {
      if (组右键 && !组右键.hidden) { 关组右键(); return; }
      if (图层面板 && !图层面板.hidden) 开图层面板(false);
      if (绘图面板 && !绘图面板.hidden) 开绘图面板(false);
      关配色浮窗();
    }
  }, true);

  /* ── 轮播开关面板（和阅读器一致：横向拨动） ── */

  let 上次拨 = 0;
  // 向 = -1 左拨（绘图面板），+1 右拨（图层面板）
  function 拨面板(向) {
    const 左开 = 绘图面板 && !绘图面板.hidden;
    const 右开 = 图层面板 && !图层面板.hidden;
    // 两边都展开时，拨向哪边就只收起另一边，留下目标侧
    if (左开 && 右开) {
      if (向 < 0) 开图层面板(false); else 开绘图面板(false);
      return;
    }
    const 当前 = 左开 ? '绘' : (右开 ? '层' : null);
    const 目标 = 向 > 0 ? '层' : '绘';
    if (当前 === 目标) return;
    if (当前) { 开绘图面板(false); 开图层面板(false); return; }
    if (目标 === '绘') 开绘图面板(true); else 开图层面板(true);
  }
  document.addEventListener('wheel', (e) => {
    if (弹窗开着() || 帮助开着() || 设置开着() || 快捷键录制) return;
    if (Math.abs(e.deltaX) < 20) return;
    if (Math.abs(e.deltaX) <= Math.abs(e.deltaY)) return;
    const 焦 = document.activeElement;
    if (焦 && /^(INPUT|TEXTAREA|SELECT)$/.test(焦.tagName)) return;
    const 现在 = Date.now();
    if (现在 - 上次拨 < 450) { e.preventDefault(); return; }
    上次拨 = 现在;
    e.preventDefault();
    // 阅读器规则：已在目标侧 → 没反应；在另一侧 → 只收起，不顺手打开；都没开 → 打开目标
    拨面板(e.deltaX > 0 ? 1 : -1);
  }, { passive: false });

  window.__绘 = {
    开: () => (绘图面板 ? !绘图面板.hidden : false),
    设开: (v) => 开绘图面板(!!v),
    工具: () => 工具,
    设工具: (名) => 设工具(名),
    测距: () => 测距点们.map((p) => [p[0], p[1]]),
    测距千米: () => 测距总千米(),
    测距清: () => { 清测距(); return true; },
    设链色: (类, i, 色) => {
      if (!模型) return false;
      模型.级色 = 模型.级色 || { 环: [], 开线: [] };
      (类 === '环' ? 模型.级色.环 : 模型.级色.开线)[i] = 色 || null;
      画(); return true;
    },
    取链色: (类, i) => (模型 && 模型.级色 ? (类 === '环' ? 模型.级色.环 : 模型.级色.开线)[i] || null : null),
    调色板开: () => (调色板 ? !调色板.hidden : false),
    设色值: (hex) => { if (!设色态(hex)) return false; 同步色界面(); 画盘(); return true; },
    取色值: () => 取色态(),
    开色: () => (高亮链 ? 开调色板(高亮链) : false),
    按确定: () => { if (色定钮) 色定钮.click(); },
    取旧色: () => 旧色,
    面探测: (x, y) => !!找面(x, y),
    面源: (x, y) => { const r = 找面(x, y); return r ? r.层.id : null; },
    模型点: (x, y) => 屏幕到模型(x, y),
    环点: (i) => (模型 && 模型.环[i] ? 模型.环[i] : null),
    模型屏: (m) => 平面到屏幕(m),
    环测试: (x, y) => { const m = 屏幕到模型(x, y); return m ? 模型.环.map((r) => 点在环内(m, r)) : null; },
    面层: (x, y) => { const 层 = 找面层(x, y); return 层 ? 层.id : null; },
    面开: (x, y) => { const 层 = 找面层(x, y); if (!层) return 'no-layer'; try { return 开面色板(层) ? 'opened' : 'false'; } catch (e) { return 'ERR ' + e.message; } },
    层数: () => 图层表.length,
    取填充: (id) => { const 层 = 图层表.find((l) => l.id === id); return 层 && 层.模型 ? 层.模型.填充 || null : null; },
    取透明: (id) => { const 层 = 图层表.find((l) => l.id === id); return 层 ? 层.透明 : null; },
    面层列表: () => 图层表.filter((l) => l.面).map((l) => l.id),
    建面: (环, 源id, 色, 洞) => { const 源 = 图层表.find((l) => l.id === 源id) || 选中层; const 层 = 建面层(环, 源, 色, 洞 || []); return 层 ? 层.名 : null; },
    面遮罩: () => 面遮罩们.map((x) => ({ 层: x.层id, 长: x.环.length, 洞长: (x.洞 || []).length, 键: 面罩键(x), 屏签: x.屏键 || '' })),
    面候选: (x, y) => { const r = 找面(x, y); return r ? { 层: r.层.id, 环长: r.环.length, 洞长: (r.洞 || []).length, 洞: (r.洞 || []).map((h) => h.length), 面积: 环面积(r.环) } : null; },
    面组: () => (模型 && Array.isArray(模型.面组) ? 模型.面组.map((g) => ({ 外: g.外, 洞: (g.洞 || []).slice() })) : null),
    面遮罩清: () => { if (面遮罩们.length) 面遮罩版本++; 面遮罩们 = []; 画(); 刷诊断(); },
    线遮罩: () => 线遮罩们.map((x) => ({ 层: x.层id, 长: x.链.length, 屏签: x.屏键 || '' })),
    线遮罩点: () => 线遮罩们.map((x) => ({ 层: x.层id, 点: x.链[0] ? [x.链[0][0], x.链[0][1]] : null })),
    线遮罩清: () => { 线遮罩们 = []; 画(); },
    取级色: (层id, 类, 号) => {
      const 层 = 图层表.find((l) => l.id === 层id);
      return 层 && 层.模型 && 层.模型.级色 && 层.模型.级色[类] ? (层.模型.级色[类][号] || null) : null;
    },
    找顶点: (x, y) => 找顶点(x, y),
    找点: (x, y) => { const 点 = 找顶点(x, y); return 点 ? { 类: 链类(点.链), 位: 点.位, 长: 点.链.length } : null; },
    开线长: () => (模型 ? 模型.开线.map((c) => c.length) : null),
    开线点: (i) => (模型 && 模型.开线[i] ? 模型.开线[i] : null),
    高亮: () => (高亮链 ? 高亮链.length : 0),
    设高亮: (i) => { const 链 = 模型 ? 模型.环.concat(模型.开线)[i] : null; 高亮链 = 链 || null; 高亮层 = 选中层 ? 选中层.id : null; 画(); return !!链; },
    顶点屏: (i) => { const 链 = 模型 ? 模型.环.concat(模型.开线)[0] : null; return 链 ? 平面到屏幕(链[i] || 链[0]) : null; },
    顶点: (i) => { const 链 = 模型 ? 模型.环.concat(模型.开线)[0] : null; return 链 ? (链[i] || 链[0]) : null; },
    找闭环: () => { const r = 找闭环(); return r ? { 点长: r.点.length, 链数: r.链们.length } : null; },
    收束闭环: () => 收束闭环(),
    闭环提交: () => { const r = 找闭环(); if (!r) return false; 提交环(r.点, r.链们); return true; },
    提交环: (环, 用链) => { 提交环(环, 用链); return true; },
  };

  window.__组 = {
    列表: () => 图层组们.map((g) => ({ id: g.id, 名: g.名, 收起: !!g.收起, 透明: g.透明 == null ? 1 : g.透明, 明度: g.明度 == null ? 1 : g.明度 })),
    新建: () => { 新建图层组(); return 图层组们[0] ? 图层组们[0].id : null; },
    加入: (组id, ids, 目标id, 侧) => 加入图层组(组id, ids, 目标id, 侧),
    选: (id) => { 设当前组(id); return 选中组; },
    当前: () => 选中组,
    设透明: (id, v) => { const g = 有效组(id); if (!g) return false; 设组统一值(g, '透明', v); 刷图层列表(); 画(); return true; },
    设明度: (id, v) => { const g = 有效组(id); if (!g) return false; 设组统一值(g, '明度', v); 刷图层列表(); 画(); return true; },
    可见: (id) => (有效组(id) ? 组可见态(id) : null),
    设可见: (id, v) => 设组可见(id, v === undefined ? undefined : !!v),
  };

  window.__层 = {
    列表: () => 图层表.map((l) => ({ id: l.id, 名: l.名, 可见: l.可见, 透明: l.透明, 明度: l.明度, 组: l.组 || null, 源: !!l.源, 摆位: l.摆位 })),
    层详情: (id) => {
      const l = 图层表.find((x) => x.id === id);
      if (!l || !l.模型) return null;
      return { id: l.id, 环数: l.模型.环.length, 开线数: l.模型.开线.length, 注记数: l.模型.注记.length, 地名数: (l.模型.地名 || []).length, 面组: l.模型.面组 || [], 图: !!l.模型.图键 };
    },
    重定心: (id) => {
      const 层 = 图层表.find((x) => x.id === id) || 选中层;
      if (!层) return false;
      const 改 = 重定心层(层);
      if (改) { 同步顶栏(); 画(); 刷诊断(); }
      return 改;
    },
    重定心待: () => [...重定心待],
    选: () => (选中层 ? 选中层.id : null),
    洋葱皮: () => 洋葱皮,
    设选: (id) => 设当前层(id),
    设名: (id, 名) => 应用层改名(id, 名),
    设可见: (id, v) => { const l = 图层表.find((x) => x.id === id); if (!l) return false; l.可见 = !!v; 画(); return true; },
    设填充: (id, 色) => { const l = 图层表.find((x) => x.id === id); if (!l || !l.模型) return false; l.模型.填充 = 色; 画(); return true; },
    删除: () => 删除选中(),
    合并: () => 合并向下(),
    撤销, 重做,
    历史长: () => 历史.栈.length,
    历史字节: () => 历史.字节,
    历史项: (i) => 历史.栈[i] || null,
    缓存引用: () => ({
      屏幕形状: 屏幕形状.length,
      顶点网格模型: 顶点网格.模型 ? 取模型信息(顶点网格.模型).编号 : null,
      面遮罩层: 面遮罩们.map((x) => x.层id),
      线遮罩层: 线遮罩们.map((x) => x.层id),
      色目标层: 色目标层 ? 色目标层.id : null,
      高亮层: 高亮层,
    }),
    记历史: () => { 记历史(); return 历史.栈.length; },
    多选: () => [...多选],
    绘制长度: () => (绘制态 ? 绘制态.链.length : 0),
    擦除半径: () => 擦除半径,
    擦一下: (x, y) => {
      const 模型现 = 模型;
      if (!模型现 || 擦屏API模型 !== 模型现 || 擦屏API版本 !== 取几何版本(模型现)) 擦屏缓存 = new WeakMap();
      擦除指针 = [x, y];
      擦路径 = [[x, y]];
      擦一遍();
      擦屏API模型 = 模型;
      擦屏API版本 = 模型 ? 取几何版本(模型) : -1;
      return 模型 ? 模型.环.length : -1;
    },
    擦距: (x, y) => { if (!模型) return null; const p = 模型.环[0] && 模型.环[0][0]; if (!p) return null; const s = 平面到屏幕(p); return s ? [s[0] - x, s[1] - y, 擦除半径] : 'null'; },
    擦除点: () => 擦除指针,
    悬停: () => (绘制悬停 ? 绘制悬停.位 : -1),
    绘指针: () => 绘指针,
    绘制: () => (绘制态 ? 绘制态.链.length : 0),
    绘制态: () => 绘制态,
    面板开: () => (图层面板 ? !图层面板.hidden : false),
  };

  /* ── 配色（照站点左下角「色」钮；与站点共用 awuwa.theme）── */
  const 色钮 = document.getElementById('色钮');
  const 配色浮窗 = document.getElementById('配色浮窗');
  const 配色单选们 = 配色浮窗 ? Array.from(配色浮窗.querySelectorAll('input[type=radio]')) : [];
  const 主题键 = 'awuwa.theme';

  function 同步配色单选() {
    const 当前 = document.documentElement.dataset.theme || 'sepia';
    for (const r of 配色单选们) r.checked = r.value === 当前;
  }

  function 关配色浮窗() {
    if (!配色浮窗) return;
    配色浮窗.hidden = true;
    色钮.setAttribute('aria-expanded', 'false');
  }

  function 应用主题(值) {
    if (值 !== 'paper' && 值 !== 'sepia' && 值 !== 'dark' && 值 !== 'auto') 值 = 'sepia';
    document.documentElement.dataset.theme = 值;
    try { localStorage.setItem(主题键, 值); } catch (错) { /* 隐私模式只本次生效 */ }
    刷配色();
    同步配色单选();
    画();
  }

  if (色钮 && 配色浮窗) {
    色钮.addEventListener('click', (e) => {
      e.stopPropagation();
      const 开 = 配色浮窗.hidden;
      配色浮窗.hidden = !开;
      色钮.setAttribute('aria-expanded', String(开));
      if (开) 同步配色单选();
    });

    for (const r of 配色单选们) {
      r.addEventListener('change', () => { if (r.checked) 应用主题(r.value); });
    }

    document.addEventListener('click', (e) => {
      if (!(e.target instanceof Element) || !e.target.closest('#色钮, #配色浮窗')) 关配色浮窗();
    });

    try {
      const 深色媒 = window.matchMedia('(prefers-color-scheme: dark)');
      const 跟系统 = () => {
        if ((document.documentElement.dataset.theme || 'sepia') !== 'auto') return;
        刷配色();
        画();
      };
      if (深色媒.addEventListener) 深色媒.addEventListener('change', 跟系统);
      else if (深色媒.addListener) 深色媒.addListener(跟系统);
    } catch (错) { /* 忽略 */ }
  }

  刷配色();
  同步配色单选();
  装数字步进();
  // Firefox 有时在首帧前还没把主题 CSS 变量算完；下一帧和 load 后各补一次，
  // 避免界面已经是深色、画布却还拿着启动时的红色缓存。
  requestAnimationFrame(() => { 刷配色(); 画(); });
  window.addEventListener('load', () => { 刷配色(); 画(); }, { once: true });

  /* ── 现场诊断记录：复现并环后一键导出 JSON ── */
  function 装诊断记录() {
    /* 站点内测暂时停用诊断：不挂按钮，也不记录/上报 */
    if (document.documentElement.dataset.嵌站 === '1') return;
    const 录 = [], 错误 = [], 上限 = 600;
    let 诊断钮 = null;
    let 上次性能 = null;
    try {
      const 存 = localStorage.getItem('awuwa-性能日志');
      if (存) 上次性能 = JSON.parse(存);
    } catch (错) { /* 本地存储不可用时忽略 */ }
    window.__上次性能 = 上次性能;
    let 上次慢帧 = null;
    try {
      const 存 = localStorage.getItem('awuwa-慢帧');
      if (存) 上次慢帧 = JSON.parse(存);
    } catch (错) { /* 本地存储不可用时忽略 */ }
    window.__上次慢帧 = 上次慢帧;
    const 存性能日志 = () => {
      try {
        localStorage.setItem('awuwa-性能日志', JSON.stringify({
          时: new Date().toISOString(),
          日志: (window.__性能日志 || []).slice(-600),
        }));
      } catch (错) { /* 本地存储不可用时忽略 */ }
    };
    window.addEventListener('pagehide', 存性能日志);
    window.addEventListener('beforeunload', 存性能日志);
    document.addEventListener('visibilitychange', () => {
      if (document.visibilityState === 'hidden') 存性能日志();
    });
    const 简 = (表) => (表 || []).map((链) => ({
      长: 链.length,
      首: 链[0] ? [链[0][0], 链[0][1]] : null,
      尾: 链.length ? [链[链.length - 1][0], 链[链.length - 1][1]] : null,
      前: 链.slice(0, 12).map((p) => [p[0], p[1]]),
    }));
    const 取显存 = () => ({
      底图: window.底图 && window.底图.资源 ? window.底图.资源() : null,
      图片: window.图片 && window.图片.资源 ? window.图片.资源() : null,
      面: window.面 && window.面.诊断 ? window.面.诊断() : null,
      矢量: window.矢量 && window.矢量.诊断 ? window.矢量.诊断() : null,
    });
    const 取显存摘要 = () => {
      const 底 = window.底图 && window.底图.资源 ? window.底图.资源() : null;
      const 图 = window.图片 && window.图片.资源 ? window.图片.资源() : null;
      const 面 = window.面 && window.面.诊断 ? window.面.诊断() : null;
      const 矢 = window.矢量 && window.矢量.诊断 ? window.矢量.诊断() : null;
      return {
        底图: 底 ? { 项数: 底.项.length, 图组数: 底.图组数, 块数: 底.块数, 估计MB: 底.估计MB } : null,
        图片: 图 ? { 图数: 图.图数, 估计MB: 图.估计MB } : null,
        面: 面 ? { 层数: 面.层数, 顶点数: 面.顶点数, 字节: 面.字节 } : null,
        矢量: 矢 ? { 层数: 矢.层数, 顶点数: 矢.顶点数, 字节: 矢.字节 } : null,
      };
    };
    window.__显存 = 取显存;
    const 快照 = (备注) => {
      const l = 选中层, m = l && l.模型;
      return {
        时: new Date().toISOString(),
        备注: 备注 || '',
        工具,
        层: l ? l.id : null,
        层名: l ? l.名 : null,
        环数: m ? m.环.length : 0,
        开线数: m ? m.开线.length : 0,
        环: m ? 简(m.环) : [],
        开线: m ? 简(m.开线) : [],
        级色: m && m.级色 ? { 环: (m.级色.环 || []).length, 开线: (m.级色.开线 || []).length } : null,
        绘制: 绘制态 ? { 链长: 绘制态.链.length, 起: 绘制态.起 ? { 位: 绘制态.起.位, 点: 绘制态.起.点 || null } : null } : null,
        参数: { 经度: 参数.经度, 纬度: 参数.纬度, 角径: 参数.角径, 旋转: 参数.旋转, 弯曲: 参数.弯曲 },
        视图: { 经度: 视图.经度, 纬度: 视图.纬度, 倍率: 视图.倍率 },
        地形: {
          开: 地形模式, 层: 地形固定层, 工具: 地形工具,
          草稿: 地形草稿 ? 地形草稿.点.length : 0,
          约束线: 地形约束.线.length, 约束面: 地形约束.面.length,
          悬停格: 地形悬停格,
        },
        主题: document.documentElement.dataset.theme || 'sepia',
        遮罩色: 取当前遮罩色(),
        套索色: (面拖拽 && 面拖拽.色) || (线套索 && 线套索.色) || null,
        套索滤镜: 套索画布 ? getComputedStyle(套索画布).filter : null,
        套索混合: 套索画布 ? getComputedStyle(套索画布).mixBlendMode : null,
        套索合成: 套索上 ? 套索上.globalCompositeOperation : null,
        套索实色,
        舞台滤镜: 舞台 ? getComputedStyle(舞台).filter : null,
        舞台混合: 舞台 ? getComputedStyle(舞台).mixBlendMode : null,
        脚本版本: 地图脚本版本,
        投影: 投影项.名,
        待办: 待办快照(),
        切换: 切换日志.slice(-5),
        平面缓存: {
          开关: 禁用平面屏缓存 ? '关' : '开',
          层裁剪: 禁用层裁剪 ? '关' : (投影项.球 ? (视图.倍率 >= 8 ? '开' : '关') : (平面层裁剪 ? '开' : '关')),
          命中: window.__性能 ? window.__性能.平中 : 0,
          未中: window.__性能 ? window.__性能.平未 : 0,
          投影耗时: window.__性能 ? window.__性能.投 : 0,
          投影点数: window.__性能 ? window.__性能.平点 : 0,
          抽稀点数: window.__性能 ? window.__性能.平简 : 0,
          原命中: window.__性能 ? window.__性能.原中 : 0,
          原未中: window.__性能 ? window.__性能.原未 : 0,
          简化像素: 平面简化像素,
        },
        性能: window.__性能 ? { ...window.__性能 } : null,
        面遮罩: window.__绘 && typeof window.__绘.面遮罩 === 'function' ? window.__绘.面遮罩() : null,
        显存: 取显存摘要(),
      };
    };
    let 记 = (类型, 额外) => {
      const e = Object.assign({ 类型 }, 快照(), 额外 || {});
      录.push(e);
      if (录.length > 上限) 录.shift();
      if (诊断钮) 诊断钮.textContent = '导出诊断 (' + 录.length + ')';
    };
    const 导出 = async () => {
      let 帧率样本 = null;
      try {
        if (window.__测帧) 帧率样本 = await window.__测帧(1500);
      } catch (错) { 错误.push('测帧: ' + String(错)); }
      const 名 = 'awuwa-诊断-' + new Date().toISOString().replace(/[-:T]/g, '').slice(0, 14) + '.json';
      const 包 = {
        页面: location.href,
        浏览器: navigator.userAgent,
        说明: '复现卡顿/并环问题后导出；总=JS 绘制（不含浏览器绘制），回调=整个 rAF 回调，后=上一帧结束到本帧开始（含绘制后/事件/定时器/直显合成），GPU/合=JS 提交/drawImage 不是 GPU 执行；直显=1 表示面和线由 DOM WebGL 层直接显示、合图应≈0，直显失=1 表示本帧遇到需回退的层序；球填/球组=平面问题面组使用 d3 球面裁剪填色的耗时/组数；同步GL/同步C2D 是一次性强制同步上界。',
        支持: window.__探针 ? window.__探针.支持 : null,
        切换日志,
        待办: 待办快照(),
        探针: window.__探针 ? window.__探针.导出数据() : null,
        错误,
        录,
        当前: 快照('导出时'),
        显存: 取显存(),
        保存性能: window.__保存性能 || null,
        性能日志: (window.__性能日志 || []).slice(-600),
        上次性能: window.__上次性能 || null,
        慢帧: window.__慢帧 || null,
        上次慢帧: window.__上次慢帧 || null,
        帧率样本,
        帧日志: (window.__帧日志 || []).slice(-600),
      };
      try { 存文件(new Blob([JSON.stringify(包, null, 2)], { type: 'application/json' }), 'application/json', 名); }
      catch (错) { 错误.push(String(错)); }
    };
    // 自动把增量事件回传到本机 4412 诊断接收器；用户只需复现，不必手动发文件。
    // 接收器不在时静默失败，不影响画布。
    const 诊断地址 = location.protocol.startsWith('http') ? 'http://' + location.hostname + ':4412/诊断' : '';
    let 已报 = 0, 报时 = 0;
    const 上报 = () => {
      if (!诊断地址) return;
      clearTimeout(报时);
      报时 = setTimeout(async () => {
        const 事件 = 录.slice(已报);
        if (!事件.length) return;
        try {
          const r = await fetch(诊断地址, {
            method: 'POST',
            headers: { 'Content-Type': 'application/json' },
            body: JSON.stringify({ 页面: location.href, 浏览器: navigator.userAgent, 事件, 当前: 快照('上报') }),
          });
          if (r.ok) 已报 += 事件.length;
        } catch (错) { /* 接收器未启动时忽略 */ }
      }, 450);
    };
    const 记旧 = 记;
    记 = (类型, 额外) => { 记旧(类型, 额外); 上报(); };
    window.__诊断记 = 记;
    window.__测帧 = (毫秒 = 1500) => new Promise((ok) => {
      const 开始 = performance.now(), 时们 = [];
      let 完 = false;
      const 收 = () => {
        if (完) return;
        完 = true;
        const 间隔 = [];
        for (let i = 1; i < 时们.length; i++) 间隔.push(时们[i] - 时们[i - 1]);
        间隔.sort((a, b) => a - b);
        const 均 = 间隔.reduce((s, x) => s + x, 0) / (间隔.length || 1);
        ok({
          时长: +(performance.now() - 开始).toFixed(1),
          帧数: 时们.length,
          平均间隔: +均.toFixed(2),
          中位间隔: +(间隔[Math.floor(间隔.length / 2)] || 0).toFixed(2),
          p95间隔: +(间隔[Math.floor(间隔.length * 0.95)] || 0).toFixed(2),
          最大间隔: +(间隔[间隔.length - 1] || 0).toFixed(2),
          帧率: +(1000 / (均 || 1)).toFixed(1),
        });
      };
      const tick = (t) => {
        if (完) return;
        时们.push(typeof t === 'number' ? t : performance.now());
        if (performance.now() - 开始 < 毫秒) requestAnimationFrame(tick);
        else 收();
      };
      requestAnimationFrame(tick);
      setTimeout(收, 毫秒 + 1500);
    });
    window.__诊断 = { 录, 快照, 导出, 上报, 测帧: window.__测帧, 显存: 取显存 };
    // ?perf=1 时额外跑一个只记录 rAF 间隔的轻量采样器，用来区分
    // “JS 画得慢”和“浏览器合成/输入事件本身只有 30fps”。
    if (new URLSearchParams(location.search).get('perf') === '1') {
      const 帧日志 = window.__帧日志 = [];
      let 上帧 = 0;
      const 记帧 = (t) => {
        const 时 = typeof t === 'number' ? t : performance.now();
        if (上帧) {
          帧日志.push({ 时: +时.toFixed(1), 间隔: +(时 - 上帧).toFixed(2), 帧: window.__性能 ? window.__性能.帧 : 0 });
          if (帧日志.length > 600) 帧日志.shift();
        }
        上帧 = 时;
        requestAnimationFrame(记帧);
      };
      requestAnimationFrame(记帧);
    }

    诊断钮 = document.createElement('button');
    诊断钮.id = '诊断钮';
    诊断钮.type = 'button';
    诊断钮.textContent = '导出诊断';
    诊断钮.title = '复现并环问题后点这里，下载现场记录 JSON';
    诊断钮.style.cssText = 'position:fixed;right:18px;top:72px;z-index:80;padding:7px 11px;border:1px solid var(--线,#c9c2b4);border-radius:8px;background:var(--面,#fff);color:var(--墨,#2b2723);font:13px/1.4 system-ui,sans-serif;box-shadow:0 2px 8px rgba(0,0,0,.12);cursor:pointer;';
    诊断钮.addEventListener('click', (e) => { e.stopPropagation(); 导出(); });
    document.body.appendChild(诊断钮);

    const 布 = document.getElementById('画布');
    if (布) {
      for (const 型 of ['pointerdown', 'pointerup', 'contextmenu']) {
        布.addEventListener(型, (e) => 记(型, { x: e.clientX, y: e.clientY, button: e.button, ctrl: e.ctrlKey, shift: e.shiftKey }), true);
      }
    }
    document.addEventListener('keydown', (e) => {
      if ((e.ctrlKey || e.metaKey) && e.key.toLowerCase() === 'z') setTimeout(() => 记('撤销键'), 30);
      if (e.key === 'Escape') setTimeout(() => 记('Escape'), 30);
    }, true);
    document.addEventListener('click', (e) => {
      const t = e.target instanceof Element ? (e.target.id || e.target.className || e.target.tagName) : '';
      setTimeout(() => 记('click后', { 目标: String(t).slice(0, 80) }), 50);
    }, true);
    window.addEventListener('error', (e) => 错误.push({ 时: new Date().toISOString(), 文: e.message, 文件: e.filename, 行: e.lineno }));
  }

  /* ── ?probe=1：低开销事件/慢帧/资源观察器 ── */
  function 装探针() {
    if (!探针开 || document.documentElement.dataset.嵌站 === '1') return;
    const 深 = 探针模式 === 'full';
    const 事件环 = [], 事件观察 = [], 标记环 = [], 慢帧环 = [], 保存环 = [], 长任务 = [], 长动画 = [], GC = [];
    const 函数计 = Object.create(null);
    const 上限 = { 事件: 400, 标记: 200, 慢帧: 200, 保存: 100, 长任务: 200, 长动画: 100, GC: 100 };
    const 支持 = { longtask: false, event: false, loaf: false, gc: false, memory: false, timerQuery: false };
    const 加环 = (环, 项, 上限数) => { 环.push(项); if (环.length > 上限数) 环.shift(); return 项; };
    const 取数 = (e) => {
      const 时 = Number(e && e.timeStamp);
      if (!isFinite(时)) return null;
      return 时 > 1e12 ? 时 - performance.timeOrigin : 时;
    };
    const 当前环境 = () => ({
      投影: 投影项.名, 视图: { 经度: 视图.经度, 纬度: 视图.纬度, 倍率: 视图.倍率 },
      主题: document.documentElement.dataset.theme || 'sepia',
      遮罩色: 取当前遮罩色(),
      脚本版本: 地图脚本版本,
      工具, dpr, 视口: [innerWidth, innerHeight], 画布: [画布.width, 画布.height],
      开关: 开关掩码, 面框: !!面框开关, GL上限dpr, 跳过: { ...探针跳过 }, 切换代,
      直显: { 开: GL直显开关, 层: !!直显层, 禁用: 直显禁用 },
      命中屏缓存: !禁用命中屏缓存,
      球面填色: !禁用球面填色,
      字号倍率: 全局设定.字号, 经纬网层: 全局设定.网层,
    });
    const 帧摘要 = () => {
      const 性 = window.__性能;
      if (!性) return null;
      return {
        帧: 性.帧, 总: 性.总, 回调: 性.回调, 后: 性.后, 排队: 性.排队, 间隔: 性.间隔,
        层: 性.层, 面: 性.面, 描: 性.描, 投: 性.投, 网: 性.网, 注: 性.注, 地: 性.地,
        面备: 性.面备, 线备: 性.线备, 图备: 性.图备, 提交: 性.提交, 合图: 性.合图,
        球填: 性.球填, 球组: 性.球组,
        面层: 性.面层, 线层: 性.线层, 图层: 性.图层, 层跳: 性.层跳, 面组: 性.面组,
        地数: 性.地数, 注数: 性.注数, 测字: 性.测字, 画请求: 性.画请求, 画合并: 性.画合并,
        直显: 性.直显, 直显失: 性.直显失,
      };
    };
    const 模块计数 = () => ({
      面: window.面 && window.面.计数 ? window.面.计数() : null,
      矢量: window.矢量 && window.矢量.计数 ? window.矢量.计数() : null,
      图片: window.图片 && window.图片.计数 ? window.图片.计数() : null,
      底图: window.底图 && window.底图.计数 ? window.底图.计数() : null,
    });
    const 差模块 = (a, b) => {
      const 出 = {};
      for (const k of Object.keys(a || {})) {
        if (!a[k] || !b || !b[k]) continue;
        const 一 = {};
        for (const n of Object.keys(a[k])) if (typeof a[k][n] === 'number') 一[n] = (b[k][n] || 0) - a[k][n];
        出[k] = 一;
      }
      return 出;
    };
    const 标 = (类型, 数据) => {
      const 项 = { 时: new Date().toISOString(), 类型, 帧: window.__性能 ? window.__性能.帧 : 0, ...当前环境(), 数据: 数据 || null };
      加环(标记环, 项, 上限.标记);
      return 项;
    };
    const 计 = (名, 耗, 额外) => {
      let 项 = 函数计[名];
      if (!项) 项 = 函数计[名] = { 次数: 0, 总: 0, 最大: 0, 最后: 0 };
      项.次数++; 项.总 += 耗; 项.最后 = 耗; if (耗 > 项.最大) 项.最大 = 耗;
      if (额外 !== undefined && 耗 >= 4) 加环(标记环, { 时: new Date().toISOString(), 类型: '计:' + 名, 帧: window.__性能 ? window.__性能.帧 : 0, 耗时: 耗, 额外, ...当前环境() }, 上限.标记);
    };
    const 资源 = () => ({
      ...当前环境(),
      待办: 待办快照(),
      切换: 切换日志.slice(-20),
      显存: window.__显存 ? window.__显存() : null,
      模块: {
        面: window.面 && window.面.诊断 ? window.面.诊断() : null,
        矢量: window.矢量 && window.矢量.诊断 ? window.矢量.诊断() : null,
        图片: window.图片 && window.图片.诊断 ? window.图片.诊断() : null,
        底图: window.底图 && window.底图.诊断 ? window.底图.诊断() : null,
      },
    });
    const 导出数据 = () => ({
      支持: { ...支持 }, 环境: 当前环境(), 函数: { ...函数计 },
      事件: 事件环, 事件观察, 标记: 标记环, 慢帧: 慢帧环, 保存: 保存环,
      长任务, 长动画, GC, 资源: 资源(),
    });
    const 探针对象 = {
      开: true, 深, 支持, 事件: 事件环, 事件观察, 标记: 标记环, 慢帧: 慢帧环, 保存: 保存环,
      长任务, 长动画, GC, 函数: 函数计,
      标, 计, 资源, 待办: 待办快照, 导出数据,
      帧(性) {
        if (!性 || (性.回调 < 50 && 性.后 < 50 && 性.总 < 50)) return;
        加环(慢帧环, {
          时: new Date().toISOString(), 帧: 性.帧, 总: 性.总, 回调: 性.回调, 后: 性.后,
          排队: 性.排队, 间隔: 性.间隔, ...当前环境(),
          帧摘要: 帧摘要(),
        }, 上限.慢帧);
      },
      同步请求: null,
      执行同步() {
        const 方式 = this.同步请求;
        if (!方式) return;
        this.同步请求 = null;
        const t = performance.now();
        const 哪 = kind => {
          const m = window[kind];
          if (m && typeof m.同步 === 'function') { try { m.同步(); } catch (错) {} }
        };
        if (方式 === 'gl' || 方式 === 'both') { 哪('面'); 哪('矢量'); 哪('图片'); 哪('底图'); }
        let c2d错 = '';
        if (方式 === 'c2d' || 方式 === 'both') {
          try { 上.getImageData(0, 0, 1, 1); } catch (错) { c2d错 = String(错); }
        }
        const 项 = 标('同步', { 方式, 耗时: performance.now() - t, c2d错 });
        this.同步结果 = 项;
        return 项;
      },
      // 第 1 步验收用：直接判定一组 [经度,纬度] 环（不依赖模型摆位）。
      环判定(环) {
        return 判定经纬环(环);
      },
      // 第 1 步验收用：只读扫描当前可见矢量层，报告跨 180°/含极点的环和面组。
      经纬环() {
        const 总 = { 环数: 0, 跨接缝: 0, 含北: 0, 含南: 0, 无经纬: 0, 面组: 0, 问题面组: 0, 层: [] };
        for (const 层 of 图层表) {
          if (!层.可见 || !层.模型 || 是图模型(层.模型) || !层.模型.环.length) continue;
          const 诊 = 面组经纬诊断(层, 层.模型);
          总.环数 += 诊.环数;
          总.跨接缝 += 诊.跨接缝;
          总.含北 += 诊.含北;
          总.含南 += 诊.含南;
          总.无经纬 += 诊.无经纬;
          总.面组 += 诊.面组;
          总.问题面组 += 诊.问题面组;
          总.层.push({
            id: 层.id, 名: 层.名,
            环数: 诊.环数, 跨接缝: 诊.跨接缝, 含北: 诊.含北, 含南: 诊.含南,
            无经纬: 诊.无经纬, 面组: 诊.面组, 问题面组: 诊.问题面组,
          });
        }
        return 总;
      },
      测绘图(毫秒 = 2000) {
        return new Promise((ok) => {
          const 开始 = performance.now(), 间隔 = [], 帧们 = [];
          const 模0 = 模块计数();
          let 上 = 0, 完 = false;
          const 收 = () => {
            if (完) return;
            完 = true;
            const 排 = [...间隔].sort((a, b) => a - b);
            const 均 = 间隔.reduce((s, x) => s + x, 0) / (间隔.length || 1);
            const 中 = 排[Math.floor(排.length / 2)] || 0;
            const 帧总 = 帧们.map((x) => x.总).filter((x) => typeof x === 'number').sort((a, b) => a - b);
            ok({
              时长: performance.now() - 开始, 帧数: 间隔.length,
              平均间隔: 均, 中位间隔: 中,
              p95间隔: 排[Math.floor(排.length * 0.95)] || 0,
              最大间隔: 排[排.length - 1] || 0,
              总中位: 帧总[Math.floor(帧总.length / 2)] || 0,
              总p95: 帧总[Math.floor(帧总.length * 0.95)] || 0,
              模块增: 差模块(模0, 模块计数()),
              帧: 帧们.slice(-12),
            });
          };
          const tick = () => {
            if (完) return;
            const 时 = performance.now();
            if (上) {
              间隔.push(时 - 上);
              const p = window.__性能;
              帧们.push(p ? { 总: p.总, 回调: p.回调, 后: p.后, 层: p.层, 合: p.合, 提交: p.提交, 面层: p.面层, 线层: p.线层 } : {});
            }
            上 = 时;
            画();
            if (performance.now() - 开始 < 毫秒) requestAnimationFrame(tick);
            else 收();
          };
          requestAnimationFrame(tick);
          setTimeout(收, 毫秒 + 1500);
        });
      },
      测一帧(方式 = 'gl') {
        this.同步请求 = 方式;
        this.同步结果 = null;
        画();
        return new Promise((ok) => {
          const 始 = performance.now();
          const 查 = setInterval(() => {
            if (!this.同步请求) { clearInterval(查); ok(this.同步结果); }
            else if (performance.now() - 始 > 3000) { clearInterval(查); this.同步请求 = null; ok({ 超时: true }); }
          }, 20);
        });
      },
      隐藏(配置 = {}) {
        if (!this.原可见) this.原可见 = { 层: new Map(), 底图: new Map() };
        for (const 层 of 图层表) {
          if (!this.原可见.层.has(层.id)) this.原可见.层.set(层.id, 层.可见);
          const 模 = 层.模型 || {};
          const 是面 = !!(层.面 || 模.填充 || (模.面组 && 模.面组.length));
          const 是线 = !!(模.环 && 模.环.length || 模.开线 && 模.开线.length);
          if ((配置.面 && 是面) || (配置.线 && 是线 && !是面) || (配置.图 && 是图模型(模))) 层.可见 = false;
        }
        if (配置.底图 && window.底图 && window.底图.项列表) {
          for (const it of window.底图.项列表()) {
            if (!this.原可见.底图.has(it.id)) this.原可见.底图.set(it.id, it.可见);
            window.底图.设可见(false, it.id);
          }
        }
        if (配置.地名 !== undefined) 探针跳过.地名 = !!配置.地名;
        if (配置.注记 !== undefined) 探针跳过.注记 = !!配置.注记;
        if (配置.网 !== undefined) 探针跳过.网 = !!配置.网;
        if (配置.面填充 !== undefined) 探针跳过.面填充 = !!配置.面填充;
        if (配置.线描边 !== undefined) 探针跳过.线描边 = !!配置.线描边;
        画();
        return { 可见层: 图层表.filter((x) => x.可见).length, 跳过: { ...探针跳过 } };
      },
      恢复() {
        if (this.原可见) {
          for (const [id, v] of this.原可见.层) {
            const 层 = 图层表.find((x) => x.id === id);
            if (层) 层.可见 = v;
          }
          for (const [id, v] of this.原可见.底图) window.底图 && window.底图.设可见(v, id);
          this.原可见 = null;
        }
        探针跳过.地名 = 探针跳过.注记 = 探针跳过.网 = 探针跳过.面填充 = 探针跳过.线描边 = false;
        画();
        return true;
      },
    };
    探针 = 探针对象;
    window.__探针 = 探针对象;
    window.__切换日志 = 切换日志;
    window.__待办 = 待办快照;
    // 事件从 window 捕获/冒泡两端计时；避免逐个改写现有处理器。
    const 事件开始 = new WeakMap();
    const 事件名 = ['pointerdown', 'pointermove', 'pointerup', 'pointercancel', 'pointerleave', 'wheel', 'dblclick', 'contextmenu'];
    let 上次移动记录 = 0;
    for (const 名 of 事件名) {
      window.addEventListener(名, (e) => 事件开始.set(e, performance.now()), true);
      window.addEventListener(名, (e) => {
        const t0 = 事件开始.get(e);
        if (!t0) return;
        const 耗 = performance.now() - t0;
        const 件时 = 取数(e);
        if (名 === 'pointermove') {
          const 现 = performance.now();
          if (耗 < 4 && 现 - 上次移动记录 < 250) return;
          上次移动记录 = 现;
        }
        加环(事件环, {
          时: new Date().toISOString(), 类型: 名, 耗时: 耗,
          入队: 件时 == null ? null : Math.max(0, t0 - 件时),
          帧: window.__性能 ? window.__性能.帧 : 0, ...当前环境(),
          指针: [e.clientX, e.clientY], 按钮: e.button, 帧摘要: 帧摘要(),
        }, 上限.事件);
      }, false);
    }
    // 可选 PerformanceObserver；不支持的类型明确记在 支持。
    const 观察 = (类型, 目标, 映射, 参数 = {}) => {
      if (!window.PerformanceObserver || !Array.isArray(PerformanceObserver.supportedEntryTypes)
          || !PerformanceObserver.supportedEntryTypes.includes(类型)) return false;
      try {
        const o = new PerformanceObserver((列) => {
          for (const e of 列.getEntries()) {
            const 项 = 映射(e);
            if (项) 加环(目标, 项, 类型 === 'longtask' ? 上限.长任务 : (类型 === 'event' ? 上限.事件 : (类型 === 'gc' ? 上限.GC : 上限.长动画)));
          }
        });
        o.observe({ type: 类型, buffered: true, ...参数 });
        return true;
      } catch (错) { return false; }
    };
    支持.longtask = 观察('longtask', 长任务, e => ({ 时: e.startTime, 时长: e.duration, 名: e.name, 归因: e.attribution ? e.attribution.map(x => ({ 名: x.name, 容器: x.containerType, 类型: x.containerType })) : [] }));
    支持.event = 观察('event', 事件观察, e => ({ 时: e.startTime, 类型: 'event:' + e.name, 时长: e.duration, 处理开始: e.processingStart, 处理结束: e.processingEnd, 交互: e.interactionId || 0 }), { durationThreshold: 16 });
    支持.loaf = 观察('long-animation-frame', 长动画, e => ({ 时: e.startTime, 时长: e.duration, 阻塞: e.blockingDuration, 渲染: e.renderStart, 样式布局: e.styleAndLayoutStart, 脚本: (e.scripts || []).slice(0, 5).map(x => ({ 名: x.name, 时长: x.duration, 强制布局: x.forcedStyleAndLayoutDuration })) }));
    支持.gc = 观察('gc', GC, e => ({ 时: e.startTime, 时长: e.duration, 类型: e.kind || '' }));
    支持.memory = typeof performance.measureUserAgentSpecificMemory === 'function';
    let 上次心跳 = performance.now();
    setInterval(() => {
      const 现 = performance.now();
      const 迟 = 现 - 上次心跳 - 100;
      if (迟 > 20) 标('主线程延迟', { 延迟: 迟 });
      上次心跳 = 现;
    }, 100);
    // 切换后资源时间线（只在探针模式，最多 5 条）
    let 资源时 = [];
    const 清资源时 = () => { for (const t of 资源时) clearTimeout(t); 资源时 = []; };
    window.addEventListener('probe:switch', () => {});
    const 探针切换后 = () => {
      清资源时();
      for (const 秒 of [0.3, 1, 2, 5, 10]) {
        资源时.push(setTimeout(() => {
          标('切换:' + 秒 + 's', { 待办: 待办快照(), 资源: 资源() });
        }, 秒 * 1000));
      }
    };
    const 原记切换 = window.__探针切换;
    window.__探针切换 = () => { 探针切换后(); if (原记切换) 原记切换(); };
    探针对象.切换后 = 探针切换后;
  }

  装诊断记录();

  装探针();
  window.__切换日志 = 切换日志;
  window.__待办 = 待办快照;
  window.__地形 = {
    切换: 地形切换,
    层级: () => 地形固定层,
    设工具: 地形设工具,
    取消工具: 地形取消工具,
    悬停: (x, y) => 更新地形悬停(x, y),
    状态: () => ({
      开: 地形模式, 层: 地形固定层, 工具: 地形工具,
      草稿点数: 地形草稿 ? 地形草稿.点.length : 0,
      悬停格: 地形悬停格, 空格: 空格按下,
      全部网格: 地形显示全部网格,
      拖拽: 拖拽 ? 拖拽.型 : null,
      悬停点: 地形悬停点 ? { 型: 地形悬停点.型, 形: 地形悬停点.形, 点: 地形悬停点.点 } : null,
      拖点: !!地形点拖拽,
      拖高: !!地形高度拖拽,
      约束: { 线: 地形约束.线.length, 面: 地形约束.面.length },
    }),
    约束: () => JSON.parse(JSON.stringify(地形约束)),
    撤销: () => 地形撤销(),
    重做: () => 地形重做(),
    历史: () => ({ 长度: 地形历史栈.length, 位: 地形历史位 }),
    有效高程: (型, 序) => {
      if (typeof 型 === 'number') { 序 = 型; 型 = '线'; }
      const 列 = 地形约束[型];
      const 项 = 列 && 列[序];
      if (!项) return null;
      return 型 === '面' ? 地形面有效高程们(项) : 地形线有效高程们(项);
    },
    高程弹窗: () => ({
      hidden: !地形高度 || 地形高度.hidden,
      text: 地形高度值 ? 地形高度值.textContent : '',
      color: 地形高度色 ? 地形高度色.style.background : '',
      left: 地形高度 ? 地形高度.style.left : '',
      top: 地形高度 ? 地形高度.style.top : '',
    }),
    清空约束: () => {
      地形结束所有交互();
      地形约束 = { 线: [], 面: [] };
      地形草稿 = null;
      地形版本++;
      地形临时提示 = '';
      if (地形模式) { 地形历史重置(); 阶段1失效('约束已变更，请重新预览'); }
      地形更新顶栏();
      if (地形模式) 排画地形();
    },
    阶段1计算: () => 阶段1执行(),
    阶段1取消: () => 阶段1取消计算(),
    阶段1关闭进度: () => { if (阶段1进度遮罩) 阶段1进度遮罩.hidden = true; },
    阶段1结果: () => 阶段1摘要(阶段1结果),
    阶段1查询: (lon, lat) => 阶段1查询(lon, lat),
    阶段1切换: () => 阶段1切换预览(),
    阶段1预览: () => ({
      开: 阶段1预览开,
      缓存格数: 阶段1预览缓存.格数,
      键: 阶段1预览缓存.键,
      进度: {
        计算中: 阶段1计算中,
        遮罩隐藏: !阶段1进度遮罩 || 阶段1进度遮罩.hidden,
        完成: 阶段1进度完成,
        步骤: 阶段1步骤状态.map((s) => ({ 键: s.键, 状态: s.状态, 进度: +(s.进度 || 0).toFixed(3), 耗时: s.耗时, 说明: s.说明 || '' })),
        日志: 阶段1进度日志 ? 阶段1进度日志.textContent : '',
      },
      UI: { 工具隐藏: !阶段1工具 || 阶段1工具.hidden, 状态: 阶段1状态 ? 阶段1状态.textContent : '', 报告钮隐藏: !阶段1报告钮 || 阶段1报告钮.hidden, 面板隐藏: !阶段1报告面板 || 阶段1报告面板.hidden },
    }),
    阶段2计算: () => 阶段2执行(),
    阶段2结果: () => 阶段2摘要(阶段2结果),
    阶段2查询: (lon, lat) => 阶段1查询(lon, lat),
    阶段2切换: () => 阶段2切换预览(),
    阶段2预览: () => ({
      开: 阶段2预览开,
      缓存格数: 阶段2预览缓存.格数,
      键: 阶段2预览缓存.键,
      进度: {
        计算中: 阶段1计算中,
        遮罩隐藏: !阶段1进度遮罩 || 阶段1进度遮罩.hidden,
        完成: 阶段1进度完成,
        步骤: 阶段1步骤状态.map((s) => ({ 键: s.键, 状态: s.状态, 进度: +(s.进度 || 0).toFixed(3), 耗时: s.耗时, 说明: s.说明 || '' })),
        日志: 阶段1进度日志 ? 阶段1进度日志.textContent : '',
      },
      UI: {
        工具隐藏: !阶段1工具 || 阶段1工具.hidden,
        状态: 阶段1状态 ? 阶段1状态.textContent : '',
        运动钮文本: 阶段2运动钮 ? 阶段2运动钮.textContent : '',
        高程钮文本: 阶段3高程钮 ? 阶段3高程钮.textContent : '',
      },
    }),
    阶段3计算: () => 阶段3执行(),
    阶段3结果: () => 阶段3摘要(阶段3结果),
    阶段3查询: (lon, lat) => 阶段1查询(lon, lat),
    阶段3切换: () => 阶段3切换预览(),
    阶段3预览: () => ({
      开: 阶段3预览开,
      缓存格数: 阶段3预览缓存.格数,
      键: 阶段3预览缓存.键,
      贴图: window.地形预览 && 地形预览.贴图 ? 地形预览.贴图() : null,
      进度: {
        计算中: 阶段1计算中,
        遮罩隐藏: !阶段1进度遮罩 || 阶段1进度遮罩.hidden,
        完成: 阶段1进度完成,
        步骤: 阶段1步骤状态.map((s) => ({ 键: s.键, 状态: s.状态, 进度: +(s.进度 || 0).toFixed(3), 耗时: s.耗时, 说明: s.说明 || '' })),
        日志: 阶段1进度日志 ? 阶段1进度日志.textContent : '',
      },
      UI: {
        工具隐藏: !阶段1工具 || 阶段1工具.hidden,
        状态: 阶段1状态 ? 阶段1状态.textContent : '',
        运动钮文本: 阶段2运动钮 ? 阶段2运动钮.textContent : '',
        高程钮文本: 阶段3高程钮 ? 阶段3高程钮.textContent : '',
      },
    }),
    加: (px, py) => 地形添点(px, py),
    擦: (px, py) => 地形擦除在(px, py),
    结束: () => 地形完成草稿(),
    点: (px, py) => 地形屏幕到经纬(px, py),
    屏位置: (a, b, c) => {
      let 型 = '线', 序 = a, 点序 = b;
      if (c !== undefined) { 型 = a; 序 = b; 点序 = c; }
      const 列 = 地形约束[型];
      const 项 = 列 && 列[序];
      return 项 && 项.点 && 项.点[点序] ? 地形经纬到屏(项.点[点序]) : null;
    },
    网格统计: () => ({
      层: 地形固定层, 格数: 地形网格缓存.格数,
      边像素: +地形边像素().toFixed(2),
      全部网格: 地形显示全部网格,
      应显示: 地形应显示网格(),
      位图: !!地形网格缓存.位图,
      待重建: !!地形网格计时,
      耗时: 地形网格缓存.耗时 == null ? null : 地形网格缓存.耗时,
    }),
    导出: 地形导出,
    导入: 地形导入,
  };

  if (地形预览画布 && window.地形预览) window.地形预览.初始化(地形预览画布);
  适配();
  window.addEventListener('load', 适配);
  应用全局设定();
  刷诊断();   // 空库启动也先画出完整的底栏，不等第一次载入
  读取缓存().catch((错) => {
    console.error('读取缓存失败', 错);
  }).finally(() => {
    // 等恢复后的绘制帧落定再揭幕，避免先闪一下默认投影/视图的经纬网。
    requestAnimationFrame(() => requestAnimationFrame(() => document.body.classList.remove('启动中')));
  });
})();
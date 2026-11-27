/* 地图工具 · 底图渲染（WebGL，多张底图栈）
 *
 * 每张底图是一个「项」：自己的 ImageBitmap、分块纹理、网格、透明度/明度/可见。
 * 画的时候按 项们 的顺序逐张画，普通 alpha 叠加（src-over），与 GPlates 的多栅格叠加一致。
 * 网格顶点仍由页面侧用当前投影算好，所以六种投影都能跟着变形。
 */
(function () {
  let 画布 = null, gl = null, 程序 = null, 球程序 = null;
  let 项们 = [];        // [{ id, 名, 图组, 原图, 图宽, 图高, 块表, 透明度, 明度, 可见, 有图 }]
  // 图组 = { 原图, 原图块, 图宽, 图高, 块表, 引用 }：再制底图共享同一组纹理，
  // 只有引用数归零时才真正 deleteTexture / close ImageBitmap。
  let 当前 = null;
  let 号 = 0;
  let 图组代 = 0;
  let 顶点数 = 0, 索引数 = 0;
  let 渲染器 = '';
  const 计 = { 画: 0, 画球: 0, 清色: 0, 块: 0, 顶点: 0, 索引: 0, 位置上传: 0, 位置字节: 0, uv上传: 0, 索引上传: 0, 网格设置: 0, 球网格设置: 0, 画布调整: 0 };

  // GLSL 的标识符只能是 ASCII
  const 顶点着色 = `attribute vec2 a_pos;
attribute vec2 a_uv;
uniform vec2 u_view;
varying vec2 v_uv;
void main() {
  v_uv = a_uv;
  gl_Position = vec4(a_pos.x / u_view.x * 2.0 - 1.0, 1.0 - a_pos.y / u_view.y * 2.0, 0.0, 1.0);
}`;

  const 片元着色 = `precision mediump float;
uniform sampler2D u_tex;
uniform float u_alpha;
uniform float u_bright;
varying vec2 v_uv;
void main() {
  vec4 c = texture2D(u_tex, v_uv);
  gl_FragColor = vec4(c.rgb * u_bright, c.a * u_alpha);
}`;

  // 球面底图：顶点是单位球上的经纬点，只在建网格时上传一次；
  // 旋转/缩放/平移/转角都是 uniform，每帧不再重建顶点。
  const 球顶点着色 = `attribute vec3 a_pos;
attribute vec2 a_uv;
uniform mat3 u_mat;
uniform float u_scale;
uniform vec2 u_center;
uniform vec2 u_view;
uniform float u_roll;
varying vec2 v_uv;
varying float v_z;
void main() {
  vec3 p = u_mat * a_pos;
  // M 的第一列是相机朝向（画面中心），所以 p.x 才是前后深度；
  // d3 正交投影的屏幕平面是 (p.y, -p.z)。
  v_uv = a_uv;
  v_z = p.x;
  float c = cos(u_roll), s = sin(u_roll);
  vec2 plane = vec2(p.y, -p.z);
  // d3 的 rotate([0,0,γ]) 是绕视线轴滚转；其屏幕效果是逆时针 -γ。
  vec2 r = vec2(plane.x * c + plane.y * s, plane.y * c - plane.x * s);
  vec2 q = r * u_scale + u_center;
  gl_Position = vec4(q.x / u_view.x * 2.0 - 1.0, 1.0 - q.y / u_view.y * 2.0, 0.0, 1.0);
}`;

  const 球片元着色 = `precision mediump float;
uniform sampler2D u_tex;
uniform float u_alpha;
uniform float u_bright;
varying vec2 v_uv;
varying float v_z;
void main() {
  if (v_z <= 0.0) discard;
  vec4 c = texture2D(u_tex, v_uv);
  gl_FragColor = vec4(c.rgb * u_bright, c.a * u_alpha);
}`;

  function 编译(类型, 源) {
    const s = gl.createShader(类型);
    gl.shaderSource(s, 源);
    gl.compileShader(s);
    if (!gl.getShaderParameter(s, gl.COMPILE_STATUS)) throw new Error('着色器编译失败：' + gl.getShaderInfoLog(s));
    return s;
  }

  function 初始化(画布元素) {
    if (gl) return true;
    画布 = 画布元素;
    // 导出 PNG 时要在同一帧里把 WebGL 画布 drawImage 到 2D 画布；
    // preserveDrawingBuffer 关掉时部分浏览器取不到刚画完的像素。
    const 参 = { premultipliedAlpha: false, alpha: true, antialias: true, preserveDrawingBuffer: true };
    gl = 画布.getContext('webgl2', 参) || 画布.getContext('webgl', 参);
    if (!gl) return false;
    try {
      const 调试 = gl.getExtension('WEBGL_debug_renderer_info');
      渲染器 = String((调试 && gl.getParameter(调试.UNMASKED_RENDERER_WEBGL)) || gl.getParameter(gl.RENDERER) || '');
    } catch (错) { 渲染器 = ''; }
    // 页面真正离开（不是 bfcache 恢复）时主动丢弃上下文：
    // Firefox 的 GPU 进程对反复刷新的旧上下文回收很慢，开发时容易累积到 GB 级。
    window.addEventListener('pagehide', (e) => {
      if (e.persisted) return;
      const ext = gl.getExtension('WEBGL_lose_context');
      if (ext) ext.loseContext();
    });
    程序 = gl.createProgram();
    gl.attachShader(程序, 编译(gl.VERTEX_SHADER, 顶点着色));
    gl.attachShader(程序, 编译(gl.FRAGMENT_SHADER, 片元着色));
    gl.linkProgram(程序);
    if (!gl.getProgramParameter(程序, gl.LINK_STATUS)) throw new Error('着色器链接失败：' + gl.getProgramInfoLog(程序));
    球程序 = gl.createProgram();
    gl.attachShader(球程序, 编译(gl.VERTEX_SHADER, 球顶点着色));
    gl.attachShader(球程序, 编译(gl.FRAGMENT_SHADER, 球片元着色));
    gl.linkProgram(球程序);
    if (!gl.getProgramParameter(球程序, gl.LINK_STATUS)) throw new Error('球着色器链接失败：' + gl.getProgramInfoLog(球程序));
    gl.useProgram(程序);
    gl.enableVertexAttribArray(gl.getAttribLocation(程序, 'a_pos'));
    gl.enableVertexAttribArray(gl.getAttribLocation(程序, 'a_uv'));
    gl.pixelStorei(gl.UNPACK_FLIP_Y_WEBGL, false);
    gl.enable(gl.BLEND);
    // 颜色正常 src-over；alpha 用 ONE 累加，否则导出透明 PNG 时 0.5 透明度会变成 0.25
    gl.blendFuncSeparate(gl.SRC_ALPHA, gl.ONE_MINUS_SRC_ALPHA, gl.ONE, gl.ONE_MINUS_SRC_ALPHA);
    if (!当前 && 项们.length) 当前 = 项们[0];
    return true;
  }

  function 新项(名, 指定id) {
    // 恢复持久化栈时复用原 id：blob 存在 底图:<id> 下，换 id 会让图片找不到
    let id = 指定id;
    if (!id || 按id(id)) id = 'B' + (++号);
    const m = /^B(\d+)$/.exec(id);
    if (m) 号 = Math.max(号, Number(m[1]));
    const it = {
      id,
      名: 名 || ('底图 ' + 号),
      图组: null, 原图: null, 原图块: null, 图宽: 0, 图高: 0,
      块表: [],
      透明度: 0.7, 明度: 1, 可见: true, 有图: false,
    };
    项们.push(it);
    return it;
  }

  function 按id(id) { return 项们.find((it) => it.id === id) || null; }
  function 目标(可选id) {
    if (可选id) return 按id(可选id);
    // 不再凭空建「底图」项：空栈时返回 null，调用方都已有 if (!it) 守卫。
    if (!当前) 当前 = 项们[0] || null;
    return 当前;
  }

  // 把图组里的共享字段同步到项上，页面其余代码仍按 it.原图/it.块表 读取。
  function 同步图(it) {
    const g = it.图组;
    if (!g) {
      it.原图 = null; it.原图块 = null; it.图宽 = 0; it.图高 = 0;
      it.块表 = []; it.有图 = false;
      return;
    }
    it.原图 = g.原图; it.原图块 = g.原图块;
    it.图宽 = g.图宽; it.图高 = g.图高;
    it.块表 = g.块表; it.有图 = !!g.原图;
  }

  // 真正释放纹理/网格缓冲；只有图组引用数归零时才调用。
  function 清空块表(g) {
    if (!g) return;
    for (const b of g.块表) {
      if (!b) continue;
      if (b.纹理) gl.deleteTexture(b.纹理);
      if (b.球网格) {
        if (b.球网格.顶点缓冲) gl.deleteBuffer(b.球网格.顶点缓冲);
        if (b.球网格.索引缓冲) gl.deleteBuffer(b.球网格.索引缓冲);
      }
      if (b.缓冲) {
        if (b.缓冲.位置) gl.deleteBuffer(b.缓冲.位置);
        if (b.缓冲.uv) gl.deleteBuffer(b.缓冲.uv);
        if (b.缓冲.索引) gl.deleteBuffer(b.缓冲.索引);
      }
    }
    g.块表.length = 0;   // 原地清空：分块() 里还持有同一个数组的引用
  }

  // 从当前图组脱离：共享时只减引用，不销毁纹理；最后一张才真正释放。
  function 脱离图组(it) {
    const g = it.图组;
    if (!g) return;
    g.引用 = Math.max(0, (g.引用 || 1) - 1);
    if (g.引用 === 0) {
      if (gl) 清空块表(g);
      if (g.原图 && g.原图.close) g.原图.close();
    }
    it.图组 = null;
    同步图(it);
  }

  // 读入图片，只解码不缩放；真正的切块推迟到知道网格密度时（分块）
  async function 设图(blob, 可选id) {
    const it = 目标(可选id);
    if (!it) return null;
    const bmp = await createImageBitmap(blob);
    // 先解码新图，再脱离旧图组：旧图若仍被副本引用，不能 close/删纹理。
    if (it.图组) 脱离图组(it);
    it.图组 = { 原图: bmp, 原图块: blob, 图宽: bmp.width, 图高: bmp.height, 块表: [], 引用: 1, 代: ++图组代 };
    同步图(it);   // 原图块保留原始字节，导出工作包时直接写回，不重新编码
    return { 宽: it.图宽, 高: it.图高 };
  }

  /*
    按网格列/行切块：块边界落在格线上，格点不会被切开。
    返回 [{ i0, i1, j0, j1, u0, u1, v0, v1 }]
  */
  function 分块(列数, 行数, 可选id) {
    const it = 目标(可选id);
    if (!it || !it.有图 || !it.图组 || !gl) return [];
    const 块表 = it.图组.块表;
    if (块表.length && 块表.__列数 === 列数 && 块表.__行数 === 行数 && 块表.__图宽 === it.图宽) {
      return 块表.map(({ i0, i1, j0, j1, u0, u1, v0, v1 }) => ({ i0, i1, j0, j1, u0, u1, v0, v1 }));
    }
    清空块表(it.图组);
    const 上限 = gl.getParameter(gl.MAX_TEXTURE_SIZE) || 4096;
    const 最大边 = Math.min(window.__底图最大边 || 4096, 上限);
    const x = (i) => (i * it.图宽) / (列数 - 1);
    const y = (j) => (j * it.图高) / (行数 - 1);
    const 列块数 = Math.max(1, Math.ceil(it.图宽 / 最大边));
    const 行块数 = Math.max(1, Math.ceil(it.图高 / 最大边));
    const 列段 = [], 行段 = [];
    for (let k = 0; k < 列块数; k++) {
      const a = Math.round((k * (列数 - 1)) / 列块数);
      const b = Math.round(((k + 1) * (列数 - 1)) / 列块数);
      列段.push([a, Math.max(a + 1, b)]);
    }
    for (let k = 0; k < 行块数; k++) {
      const a = Math.round((k * (行数 - 1)) / 行块数);
      const b = Math.round(((k + 1) * (行数 - 1)) / 行块数);
      行段.push([a, Math.max(a + 1, b)]);
    }
    const 画 = document.createElement('canvas');
    const 上 = 画.getContext('2d');
    for (const [a0, a1] of 列段) {
      for (const [b0, b1] of 行段) {
        const sx0 = Math.floor(x(a0)), sx1 = Math.min(it.图宽, Math.ceil(x(a1)));
        const sy0 = Math.floor(y(b0)), sy1 = Math.min(it.图高, Math.ceil(y(b1)));
        const tw = Math.max(1, sx1 - sx0), th = Math.max(1, sy1 - sy0);
        画.width = tw; 画.height = th;
        上.clearRect(0, 0, tw, th);
        上.drawImage(it.原图, sx0, sy0, tw, th, 0, 0, tw, th);
        const 纹理 = gl.createTexture();
        gl.bindTexture(gl.TEXTURE_2D, 纹理);
        gl.texParameteri(gl.TEXTURE_2D, gl.TEXTURE_WRAP_S, gl.CLAMP_TO_EDGE);
        gl.texParameteri(gl.TEXTURE_2D, gl.TEXTURE_WRAP_T, gl.CLAMP_TO_EDGE);
        gl.texParameteri(gl.TEXTURE_2D, gl.TEXTURE_MIN_FILTER, gl.LINEAR);
        gl.texParameteri(gl.TEXTURE_2D, gl.TEXTURE_MAG_FILTER, gl.LINEAR);
        gl.texImage2D(gl.TEXTURE_2D, 0, gl.RGBA, gl.RGBA, gl.UNSIGNED_BYTE, 画);
        块表.push({
          纹理, i0: a0, i1: a1, j0: b0, j1: b1,
          u0: sx0 / it.图宽, u1: sx1 / it.图宽, v0: sy0 / it.图高, v1: sy1 / it.图高,
          w: tw, h: th,
          网格: null,
        });
      }
    }
    块表.__列数 = 列数;
    块表.__行数 = 行数;
    块表.__图宽 = it.图宽;
    return 块表.map(({ i0, i1, j0, j1, u0, u1, v0, v1 }) => ({ i0, i1, j0, j1, u0, u1, v0, v1 }));
  }

  // 每帧由页面侧算好屏幕坐标，按块交给这里；可选 id 指定哪张底图。
  // 位置每帧更新，但 GL 缓冲只创建一次，不再每帧 createBuffer/deleteBuffer。
  function 设网格(序号, 位置, 索引, 可选id, 拓扑签 = null) {
    计.网格设置++;
    const it = 目标(可选id);
    if (!it) return;
    const b = it.块表[序号];
    if (!b) return;
    const n = 位置.length / 4;
    let 填UV = true;
    if (!b.网格 || b.网格.顶点数 !== n || b.网格.索引.length !== 索引.length) {
      b.网格 = {
        位置: new Float32Array(n * 2),
        uv: new Float32Array(n * 2),
        索引: new Uint16Array(索引),
        顶点数: n,
        拓扑签,
        位置脏: true,
        uv脏: true,
        索引脏: true,
      };
      if (!b.缓冲) b.缓冲 = { 位置: gl.createBuffer(), uv: gl.createBuffer(), 索引: gl.createBuffer(), 位置容量: 0 };
    } else {
      // 投影平移/缩放时，格点可见性和块边界通常不变：UV、索引可原样复用，
      // 只重传位置。只有拓扑签名变化才重传另外两条缓冲。
      const 同拓扑 = 拓扑签 != null && b.网格.拓扑签 === 拓扑签;
      填UV = !同拓扑;
      if (!同拓扑) {
        b.网格.索引.set(索引);
        b.网格.拓扑签 = 拓扑签;
        b.网格.uv脏 = true;
        b.网格.索引脏 = true;
      }
      b.网格.位置脏 = true;
    }
    const g = b.网格;
    for (let i = 0, k = 0; i < 位置.length; i += 4, k += 2) {
      g.位置[k] = 位置[i];
      g.位置[k + 1] = 位置[i + 1];
      if (填UV) {
        g.uv[k] = 位置[i + 2];
        g.uv[k + 1] = 位置[i + 3];
      }
    }
  }

  function 画(视宽, 视高) {
    if (!gl) return;
    计.画++;
    gl.useProgram(程序);
    gl.viewport(0, 0, 画布.width, 画布.height);
    gl.clearColor(0, 0, 0, 0);
    gl.clear(gl.COLOR_BUFFER_BIT);
    计.清色++;
    顶点数 = 0; 索引数 = 0;
    const 位址 = gl.getAttribLocation(程序, 'a_pos');
    const uv址 = gl.getAttribLocation(程序, 'a_uv');
    const 透明址 = gl.getUniformLocation(程序, 'u_alpha');
    const 明度址 = gl.getUniformLocation(程序, 'u_bright');
    if (位址 >= 0) gl.enableVertexAttribArray(位址);
    if (uv址 >= 0) gl.enableVertexAttribArray(uv址);
    gl.uniform1i(gl.getUniformLocation(程序, 'u_tex'), 0);
    gl.uniform2f(gl.getUniformLocation(程序, 'u_view'), 视宽, 视高);
    gl.activeTexture(gl.TEXTURE0);
    for (const it of 项们) {
      if (!it.可见 || !it.有图 || !it.块表.length) continue;
      gl.uniform1f(透明址, it.透明度);
      gl.uniform1f(明度址, it.明度);
      for (const b of it.块表) {
        const g = b.网格;
        if (!g || !g.索引.length || !b.缓冲) continue;
        gl.bindBuffer(gl.ARRAY_BUFFER, b.缓冲.位置);
        if (b.缓冲.位置容量 !== g.位置.byteLength) {
          gl.bufferData(gl.ARRAY_BUFFER, g.位置, gl.DYNAMIC_DRAW);
          b.缓冲.位置容量 = g.位置.byteLength;
          计.位置上传++; 计.位置字节 += g.位置.byteLength;
          g.位置脏 = false;
        } else if (g.位置脏) {
          gl.bufferSubData(gl.ARRAY_BUFFER, 0, g.位置);
          计.位置上传++; 计.位置字节 += g.位置.byteLength;
          g.位置脏 = false;
        }
        gl.vertexAttribPointer(位址, 2, gl.FLOAT, false, 0, 0);
        gl.bindBuffer(gl.ARRAY_BUFFER, b.缓冲.uv);
        if (g.uv脏) { gl.bufferData(gl.ARRAY_BUFFER, g.uv, gl.STATIC_DRAW); 计.uv上传++; g.uv脏 = false; }
        gl.vertexAttribPointer(uv址, 2, gl.FLOAT, false, 0, 0);
        gl.bindBuffer(gl.ELEMENT_ARRAY_BUFFER, b.缓冲.索引);
        if (g.索引脏) { gl.bufferData(gl.ELEMENT_ARRAY_BUFFER, g.索引, gl.STATIC_DRAW); 计.索引上传++; g.索引脏 = false; }
        gl.bindTexture(gl.TEXTURE_2D, b.纹理);
        gl.drawElements(gl.TRIANGLES, g.索引.length, gl.UNSIGNED_SHORT, 0);
        计.块++; 计.顶点 += g.顶点数; 计.索引 += g.索引.length;
        顶点数 += g.顶点数;
        索引数 += g.索引.length;
      }
    }
  }

  // 球面网格：位置是单位球坐标（3 个 float）+ uv（2 个 float），
  // 只在页面侧签名变化时重建，之后每帧只改 uniform。
  function 设球网格(序号, 位置, 索引, 可选id) {
    计.球网格设置++;
    const it = 目标(可选id);
    if (!it) return;
    const b = it.块表[序号];
    if (!b) return;
    if (!b.球网格) {
      b.球网格 = {
        顶点缓冲: gl.createBuffer(),
        索引缓冲: gl.createBuffer(),
        顶点数: 位置.length / 5,
        索引数: 索引.length,
      };
      gl.bindBuffer(gl.ARRAY_BUFFER, b.球网格.顶点缓冲);
      gl.bufferData(gl.ARRAY_BUFFER, new Float32Array(位置), gl.STATIC_DRAW);
      gl.bindBuffer(gl.ELEMENT_ARRAY_BUFFER, b.球网格.索引缓冲);
      gl.bufferData(gl.ELEMENT_ARRAY_BUFFER, new Uint16Array(索引), gl.STATIC_DRAW);
    }
  }

  function 画球(矩阵, 缩放, 中心x, 中心y, 视宽, 视高, 转角) {
    if (!gl || !球程序) return;
    计.画球++;
    gl.useProgram(球程序);
    gl.viewport(0, 0, 画布.width, 画布.height);
    gl.clearColor(0, 0, 0, 0);
    gl.clear(gl.COLOR_BUFFER_BIT);
    计.清色++;
    顶点数 = 0; 索引数 = 0;
    const 位址 = gl.getAttribLocation(球程序, 'a_pos');
    const uv址 = gl.getAttribLocation(球程序, 'a_uv');
    gl.enableVertexAttribArray(位址);
    gl.enableVertexAttribArray(uv址);
    gl.uniformMatrix3fv(gl.getUniformLocation(球程序, 'u_mat'), false, 矩阵);
    gl.uniform1f(gl.getUniformLocation(球程序, 'u_scale'), 缩放);
    gl.uniform2f(gl.getUniformLocation(球程序, 'u_center'), 中心x, 中心y);
    gl.uniform2f(gl.getUniformLocation(球程序, 'u_view'), 视宽, 视高);
    gl.uniform1f(gl.getUniformLocation(球程序, 'u_roll'), 转角 * Math.PI / 180);
    gl.uniform1i(gl.getUniformLocation(球程序, 'u_tex'), 0);
    const 透明址 = gl.getUniformLocation(球程序, 'u_alpha');
    const 明度址 = gl.getUniformLocation(球程序, 'u_bright');
    gl.activeTexture(gl.TEXTURE0);
    for (const it of 项们) {
      if (!it.可见 || !it.有图 || !it.块表.length) continue;
      gl.uniform1f(透明址, it.透明度);
      gl.uniform1f(明度址, it.明度);
      for (const b of it.块表) {
        const g = b.球网格;
        if (!g) continue;
        gl.bindBuffer(gl.ARRAY_BUFFER, g.顶点缓冲);
        gl.vertexAttribPointer(位址, 3, gl.FLOAT, false, 5 * 4, 0);
        gl.vertexAttribPointer(uv址, 2, gl.FLOAT, false, 5 * 4, 3 * 4);
        gl.bindBuffer(gl.ELEMENT_ARRAY_BUFFER, g.索引缓冲);
        gl.bindTexture(gl.TEXTURE_2D, b.纹理);
        gl.drawElements(gl.TRIANGLES, g.索引数, gl.UNSIGNED_SHORT, 0);
        计.块++; 计.顶点 += g.顶点数; 计.索引 += g.索引数;
        顶点数 += g.顶点数;
        索引数 += g.索引数;
      }
    }
  }

  function 清空(可选id) {
    const it = 目标(可选id);
    if (!it) return;
    // 共享时只脱离本项；副本仍保留同一组纹理和图组。
    脱离图组(it);
    if (gl) {
      gl.viewport(0, 0, 画布.width, 画布.height);
      gl.clearColor(0, 0, 0, 0);
      gl.clear(gl.COLOR_BUFFER_BIT);
    }
  }

  function 删除项(id) {
    const i = 项们.findIndex((it) => it.id === id);
    if (i < 0) return false;
    const it = 项们[i];
    // 引用计数归零时 脱离图组 会释放纹理并 close 原图；否则留给副本。
    脱离图组(it);
    项们.splice(i, 1);
    if (当前 === it) 当前 = 项们[0] || null;
    return true;
  }

  // 再制：共享原图的 ImageBitmap、分块表与 GL 纹理，不重新编码/解码/上传。
  // 名称、透明度、明度、可见、排序仍是各张自己的；最后一张删除时才释放纹理。
  function 再制项(id, 名) {
    const src = 按id(id);
    if (!src || !src.图组) return null;
    const it = 新项(名 || (src.名 + ' 副本'));
    it.图组 = src.图组;
    it.图组.引用 = (it.图组.引用 || 1) + 1;
    同步图(it);
    it.透明度 = src.透明度;
    it.明度 = src.明度;
    it.可见 = src.可见;
    return it.id;
  }

  // 显存估算：共享图组只统计一次，避免再制副本把同一批纹理重复算进去。
  function 资源统计() {
    const 组们 = new Set();
    const 项 = [];
    let 纹理像素 = 0, 块数 = 0;
    for (const it of 项们) {
      const g = it.图组;
      const 本像素 = g ? g.块表.reduce((n, b) => n + (b.w || 0) * (b.h || 0), 0) : 0;
      if (g && !组们.has(g)) {
        组们.add(g);
        纹理像素 += 本像素;
        块数 += g.块表.length;
      }
      项.push({
        id: it.id, 名: it.名, 可见: it.可见, 有图: it.有图,
        图宽: it.图宽, 图高: it.图高, 共享: g ? g.引用 : 0,
        块数: g ? g.块表.length : 0, 纹理像素: 本像素,
      });
    }
    return {
      项, 图组数: 组们.size, 块数, 纹理像素,
      估计MB: +(纹理像素 * 4 / 1048576).toFixed(1),
      画布宽: 画布 ? 画布.width : 0, 画布高: 画布 ? 画布.height : 0,
      渲染器,
      计: { ...计 },
    };
  }

  window.底图 = {
    初始化, 设图, 分块, 设网格, 画, 设球网格, 画球, 清空, 资源: 资源统计,
    计数: () => ({ ...计 }),
    同步: () => { if (gl) gl.finish(); },
    新建: (名, 指定id) => 新项(名, 指定id).id,
    再制: (id, 名) => 再制项(id, 名),
    共享: (id) => { const it = 按id(id); const g = it && it.图组; return g ? { 引用: g.引用, 图: g.原图, 块表: g.块表 } : null; },
    项列表: () => 项们.map((it) => ({ id: it.id, 名: it.名, 有图: it.有图, 可见: it.可见, 透明度: it.透明度, 明度: it.明度, 图宽: it.图宽, 图高: it.图高, 代: it.图组 ? it.图组.代 : 0 })),
    选取: (id) => { const it = 按id(id); if (it) 当前 = it; return !!it; },
    删除: 删除项,
    取源: (id) => { const it = 按id(id); return it ? it.原图块 : null; },
    导出: (id) => { const it = 按id(id); if (!it || !it.原图) return null; const c = document.createElement('canvas'); c.width = it.图宽; c.height = it.图高; c.getContext('2d').drawImage(it.原图, 0, 0); return c.toDataURL('image/png'); },
    设名: (id, 名) => { const it = 按id(id); if (it && 名 && String(名).trim()) it.名 = String(名).trim(); return !!it; },
    排序: (ids) => { const m = new Map(项们.map((it) => [it.id, it])); const 新 = []; for (const id of ids) { const it = m.get(id); if (it) { 新.push(it); m.delete(id); } } for (const it of m.values()) 新.push(it); 项们 = 新; },
    有图: (id) => { const it = id ? 按id(id) : 当前; return !!(it && it.有图); },
    设透明度: (v, id) => { const it = 目标(id); if (it) it.透明度 = Math.max(0, Math.min(1, Number(v))); },
    设明度: (v, id) => { const it = 目标(id); if (it) it.明度 = Math.max(0.2, Math.min(2, Number(v))); },
    设可见: (v, id) => { const it = 目标(id); if (it) it.可见 = !!v; },
    取透明度: (id) => { const it = 目标(id); return it ? it.透明度 : 0; },
    取明度: (id) => { const it = 目标(id); return it ? it.明度 : 1; },
    统计: () => ({ 顶点数, 索引数, 透明度: 当前 ? 当前.透明度 : 0, 明度: 当前 ? 当前.明度 : 1, 有图: !!(当前 && 当前.有图), 块数: 当前 ? 当前.块表.length : 0, 图宽: 当前 ? 当前.图宽 : 0, 图高: 当前 ? 当前.图高 : 0, 张数: 项们.length }),
    诊断: () => ({ 顶点数, 索引数, 球程序: !!球程序, 程序: !!程序, 位址: 程序 ? gl.getAttribLocation(程序, 'a_pos') : -9, uv址: 程序 ? gl.getAttribLocation(程序, 'a_uv') : -9, 缓冲: 项们.map((it) => it.块表.map((b) => !!b.缓冲)), gl: !!gl, 错误: gl ? gl.getError() : null, 渲染器, 保留缓冲: gl ? !!(gl.getContextAttributes && gl.getContextAttributes().preserveDrawingBuffer) : false, 计: { ...计 }, 块: 项们.map((it) => ({ id: it.id, 可见: it.可见, 有图: it.有图, 块数: it.块表.length, 网格: it.块表.map((b) => !!(b.网格 && b.网格.索引.length)), 球网格: it.块表.map((b) => !!(b.球网格 && b.球网格.索引数)) })) }),
    块取样: (序号, id) => {
      const it = 目标(id);
      if (!it) return null;
      const b = it.块表[序号];
      if (!b || !it.原图) return null;
      const sx = Math.round(b.u0 * it.图宽), sy = Math.round(b.v0 * it.图高);
      const tw = Math.max(1, Math.round((b.u1 - b.u0) * it.图宽)), th = Math.max(1, Math.round((b.v1 - b.v0) * it.图高));
      const 画布2 = document.createElement('canvas');
      画布2.width = tw; 画布2.height = th;
      const 上2 = 画布2.getContext('2d');
      上2.drawImage(it.原图, sx, sy, tw, th, 0, 0, tw, th);
      return { 尺寸: [tw, th], 中心: Array.from(上2.getImageData(Math.floor(tw / 2), Math.floor(th / 2), 1, 1).data) };
    },
    块信息: (id) => { const it = 目标(id); return it ? it.块表.map((b) => ({ i0: b.i0, i1: b.i1, j0: b.j0, j1: b.j1, u0: b.u0, u1: b.u1, v0: b.v0, v1: b.v1, 有点: !!(b.网格 && b.网格.索引.length) })) : []; },
    取样: (x, y) => {
      if (!gl) return null;
      const dpr = 画布.width / (画布.clientWidth || 1);
      const px = new Uint8Array(4);
      gl.readPixels(Math.round(x * dpr), Math.round(画布.height - y * dpr), 1, 1, gl.RGBA, gl.UNSIGNED_BYTE, px);
      return [px[0], px[1], px[2], px[3]];
    },
  };
})();

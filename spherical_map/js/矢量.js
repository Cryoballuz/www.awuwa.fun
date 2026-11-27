// GPU 矢量线层：地球仪模式下把线宽 1.4px 的折线一次画进离屏 WebGL2 画布，
// 再按图层顺序合成到 2D 画布。线段是单位球向量，每帧只更新矩阵/缩放/滚转 uniform。
// 不负责面填充、图片、注记、选中框；这些仍走 Canvas2D，保证命中测试和交互不变。
(function () {
  try {
  const 画布 = document.createElement('canvas');
  const gl = 画布.getContext('webgl2', {
    alpha: true,
    antialias: true,
    premultipliedAlpha: false,
    // 画完立刻在同一个 画立即() 任务里 drawImage 到 2D 主画布，不需要跨帧保留。
    // 保留缓冲会让浏览器多留一张整屏后备纹理；高倍率/4K 下这是白占显存。
    preserveDrawingBuffer: false,
    depth: false,
  });
  const 停用 = (错) => {
    window.矢量 = {
      可用: false, 错,
      诊断: () => ({ 可用: false, 错, 层数: 0, 顶点数: 0, 字节: 0, 宽: 0, 高: 0 }),
    };
  };
  if (!gl) { 停用('webgl2 不可用'); return; }
  // SwiftShader/llvmpipe 等软件 WebGL 对实例化线段的代价远高于 CPU 描边；
  // 自动退回页面原有的 Canvas2D 线层，避免无 GPU 环境反而比不用 WebGL 更卡。
  const 调试 = gl.getExtension('WEBGL_debug_renderer_info');
  const 渲染器 = String((调试 && gl.getParameter(调试.UNMASKED_RENDERER_WEBGL))
    || gl.getParameter(gl.RENDERER) || '');
  if (/swiftshader|llvmpipe|softpipe|software|basic render/i.test(渲染器)) {
    停用('软件 WebGL（' + 渲染器 + '），改用 CPU 线层');
    console.warn('矢量线：检测到软件 WebGL，改用 CPU 线层', 渲染器);
    return;
  }
  const 计 = { 设层: 0, 设层跳过: 0, 上传字节: 0, 画: 0, 提交层: 0, 段: 0, 绘制调用: 0, 清色: 0, 画布调整: 0, 范围组: 0 };
  window.addEventListener('pagehide', (e) => {
    if (e.persisted) return;
    const ext = gl.getExtension('WEBGL_lose_context');
    if (ext) ext.loseContext();
  });

  const 顶点着色 = `#version 300 es
precision highp float;
layout(location = 0) in vec2 a_corner;
layout(location = 1) in vec3 a_p0;
layout(location = 2) in vec3 a_p1;
layout(location = 3) in vec3 a_color;
uniform mat3 u_mat;
uniform float u_scale;
uniform vec2 u_center;
uniform vec2 u_view;
uniform float u_roll;
uniform float u_line;
out vec3 v_color;

vec2 projectPt(vec3 p) {
  vec2 q = vec2(p.y, -p.z);
  float c = cos(u_roll);
  float s = sin(u_roll);
  q = vec2(q.x * c + q.y * s, q.y * c - q.x * s);
  return q * u_scale + u_center;
}

void main() {
  // 每个实例是一条线段，a_corner 来自固定的四角基础顶点。
  vec3 p0 = u_mat * a_p0;
  vec3 p1 = u_mat * a_p1;
  if (p0.x <= 0.0 && p1.x <= 0.0) {
    gl_Position = vec4(2.0, 2.0, 2.0, 1.0);
    v_color = a_color;
    return;
  }
  if (p0.x <= 0.0) p0 = mix(p0, p1, p0.x / (p0.x - p1.x));
  if (p1.x <= 0.0) p1 = mix(p1, p0, p1.x / (p1.x - p0.x));
  vec2 s0 = projectPt(p0);
  vec2 s1 = projectPt(p1);
  vec2 d = s1 - s0;
  float l = length(d);
  if (l < 0.0001) {
    gl_Position = vec4(2.0, 2.0, 2.0, 1.0);
    v_color = a_color;
    return;
  }
  vec2 dir = d / l;
  vec2 n = vec2(-dir.y, dir.x);
  float halfLine = u_line * 0.5;
  vec2 a0 = s0 - dir * halfLine;
  vec2 a1 = s1 + dir * halfLine;
  vec2 p = mix(a0, a1, a_corner.x) + n * (a_corner.y * halfLine);
  gl_Position = vec4(p.x / u_view.x * 2.0 - 1.0, 1.0 - p.y / u_view.y * 2.0, 0.0, 1.0);
  v_color = a_color;
}
`;

  const 片元着色 = `#version 300 es
precision mediump float;
in vec3 v_color;
uniform float u_alpha;
uniform float u_dim;
out vec4 outColor;
void main() {
  outColor = vec4(v_color * u_dim, u_alpha);
}
`;

  function 编译(类型, 源) {
    const s = gl.createShader(类型);
    gl.shaderSource(s, 源);
    gl.compileShader(s);
    if (!gl.getShaderParameter(s, gl.COMPILE_STATUS)) {
      const 错 = gl.getShaderInfoLog(s);
      gl.deleteShader(s);
      throw new Error('矢量线着色器编译失败: ' + 错);
    }
    return s;
  }
  const 程序 = gl.createProgram();
  gl.attachShader(程序, 编译(gl.VERTEX_SHADER, 顶点着色));
  gl.attachShader(程序, 编译(gl.FRAGMENT_SHADER, 片元着色));
  gl.linkProgram(程序);
  if (!gl.getProgramParameter(程序, gl.LINK_STATUS)) {
    throw new Error('矢量线着色器链接失败: ' + gl.getProgramInfoLog(程序));
  }

  const 位置 = {
    矩阵: gl.getUniformLocation(程序, 'u_mat'),
    缩放: gl.getUniformLocation(程序, 'u_scale'),
    中心: gl.getUniformLocation(程序, 'u_center'),
    视: gl.getUniformLocation(程序, 'u_view'),
    滚转: gl.getUniformLocation(程序, 'u_roll'),
    线宽: gl.getUniformLocation(程序, 'u_line'),
    透明: gl.getUniformLocation(程序, 'u_alpha'),
    明度: gl.getUniformLocation(程序, 'u_dim'),
  };

  // 每段 9 个 float；不再在 CPU 端展开成 4 顶点 + 6 索引，而是每个实例一条线段。
  const 每段浮点 = 9;
  const 每段字节 = 每段浮点 * 4;
  const 基础顶点 = new Float32Array([0, -1, 1, -1, 0, 1, 1, 1]);

  // 固定四角基础缓冲：所有线层共用；实例属性提供 p0/p1/color。
  const 基础缓冲 = gl.createBuffer();
  gl.bindBuffer(gl.ARRAY_BUFFER, 基础缓冲);
  gl.bufferData(gl.ARRAY_BUFFER, 基础顶点, gl.STATIC_DRAW);
  gl.bindBuffer(gl.ARRAY_BUFFER, null);

  const 层表 = new Map(); // id -> { 数据, 缓冲, 段数, 容量段, vao }
  let 当前宽 = 0, 当前高 = 0;

  function 建设层VAO(缓冲) {
    const vao = gl.createVertexArray();
    gl.bindVertexArray(vao);
    gl.bindBuffer(gl.ARRAY_BUFFER, 基础缓冲);
    gl.enableVertexAttribArray(0);
    gl.vertexAttribPointer(0, 2, gl.FLOAT, false, 8, 0);
    gl.vertexAttribDivisor(0, 0);
    gl.bindBuffer(gl.ARRAY_BUFFER, 缓冲);
    for (let k = 1; k <= 3; k++) {
      gl.enableVertexAttribArray(k);
      gl.vertexAttribPointer(k, 3, gl.FLOAT, false, 每段字节, (k - 1) * 12);
      gl.vertexAttribDivisor(k, 1);
    }
    gl.bindVertexArray(null);
    return vao;
  }

  function 设层(id, 数据) {
    const 旧 = 层表.get(id);
    if (旧 && 旧.数据 === 数据) { 计.设层跳过++; return; }
    计.设层++;
    const 段数 = Math.floor(数据.length / 每段浮点);
    if (旧) {
      // 段数缩小或不变时只更新实例缓冲，保留 VAO/缓冲，不每帧 delete/create。
      if (段数 <= 旧.容量段) {
        gl.bindBuffer(gl.ARRAY_BUFFER, 旧.缓冲);
        gl.bufferSubData(gl.ARRAY_BUFFER, 0, 数据);
        计.上传字节 += 数据.byteLength;
        gl.bindBuffer(gl.ARRAY_BUFFER, null);
        旧.数据 = 数据;
        旧.段数 = 段数;
        旧.顶点数 = 段数;
        return;
      }
      gl.deleteBuffer(旧.缓冲);
      gl.deleteVertexArray(旧.vao);
    }
    const 容量段 = Math.max(1, Math.max(段数, 旧 ? Math.ceil(旧.容量段 * 1.5) : 段数));
    const 顶点 = new Float32Array(容量段 * 每段浮点);
    顶点.set(数据.subarray(0, 段数 * 每段浮点));
    const 缓冲 = gl.createBuffer();
    gl.bindBuffer(gl.ARRAY_BUFFER, 缓冲);
    gl.bufferData(gl.ARRAY_BUFFER, 顶点, gl.DYNAMIC_DRAW);
    计.上传字节 += 顶点.byteLength;
    gl.bindBuffer(gl.ARRAY_BUFFER, null);
    const vao = 建设层VAO(缓冲);
    层表.set(id, { 数据, 缓冲, 段数, 容量段, 顶点数: 段数, vao });
  }

  function 清层(id) {
    const 项 = 层表.get(id);
    if (!项) return;
    gl.deleteBuffer(项.缓冲);
    gl.deleteVertexArray(项.vao);
    层表.delete(id);
  }

  function 设实例偏移(项, 起段) {
    gl.bindBuffer(gl.ARRAY_BUFFER, 项.缓冲);
    const 偏移 = 起段 * 每段字节;
    for (let k = 1; k <= 3; k++) {
      gl.enableVertexAttribArray(k);
      gl.vertexAttribPointer(k, 3, gl.FLOAT, false, 每段字节, 偏移 + (k - 1) * 12);
      gl.vertexAttribDivisor(k, 1);
    }
  }

  // 直显层没有线可画时也要清空，否则会残留上一帧的线。
  function 清空(参数) {
    if (!参数) return false;
    const w = Math.max(1, Math.round(参数.宽 * 参数.dpr));
    const h = Math.max(1, Math.round(参数.高 * 参数.dpr));
    if (w !== 当前宽 || h !== 当前高) {
      画布.width = w;
      画布.height = h;
      当前宽 = w;
      当前高 = h;
      计.画布调整++;
    }
    gl.viewport(0, 0, w, h);
    gl.disable(gl.DEPTH_TEST);
    gl.disable(gl.CULL_FACE);
    gl.clearColor(0, 0, 0, 0);
    gl.clear(gl.COLOR_BUFFER_BIT);
    计.清色++;
    return true;
  }

  function 画(层们, 参数) {
    计.画++;
    let 有 = false;
    for (const 层 of 层们) {
      const 项 = 层表.get(层.id);
      if (项 && 项.顶点数) { 有 = true; break; }
    }
    if (!有) return false;
    const w = Math.max(1, Math.round(参数.宽 * 参数.dpr));
    const h = Math.max(1, Math.round(参数.高 * 参数.dpr));
    if (w !== 当前宽 || h !== 当前高) {
      画布.width = w;
      画布.height = h;
      当前宽 = w;
      当前高 = h;
      计.画布调整++;
    }
    gl.viewport(0, 0, w, h);
    gl.disable(gl.DEPTH_TEST);
    gl.disable(gl.CULL_FACE);
    gl.enable(gl.BLEND);
    gl.blendFunc(gl.SRC_ALPHA, gl.ONE_MINUS_SRC_ALPHA);
    gl.clearColor(0, 0, 0, 0);
    gl.clear(gl.COLOR_BUFFER_BIT);
    计.清色++;
    gl.useProgram(程序);
    gl.uniformMatrix3fv(位置.矩阵, false, 参数.矩阵);
    // 缩放与中心/视口统一用设备像素；否则 DPR>1 时线层会缩成一个更小的球。
    gl.uniform1f(位置.缩放, 参数.缩放 * 参数.dpr);
    gl.uniform2f(位置.中心, 参数.中心x * 参数.dpr, 参数.中心y * 参数.dpr);
    gl.uniform2f(位置.视, w, h);
    gl.uniform1f(位置.滚转, (参数.滚转 || 0) * Math.PI / 180);
    gl.uniform1f(位置.线宽, 参数.线宽 * 参数.dpr);
    for (const 层 of 层们) {
      const 项 = 层表.get(层.id);
      if (!项 || !项.顶点数) continue;
      计.提交层++;
      gl.uniform1f(位置.透明, 层.alpha == null ? 1 : 层.alpha);
      gl.uniform1f(位置.明度, isFinite(层.明度) ? 层.明度 : 1);
      gl.bindVertexArray(项.vao);
      const 范围们 = Array.isArray(层.范围们) ? 层.范围们 : null;
      if (范围们) {
        for (const r of 范围们) {
          const 起 = Math.max(0, Math.floor(r.起 || 0));
          const 数 = Math.min(项.段数 - 起, Math.max(0, Math.floor(r.数 || 0)));
          if (数 > 0) {
            设实例偏移(项, 起);
            gl.drawArraysInstanced(gl.TRIANGLE_STRIP, 0, 4, 数);
            计.绘制调用++; 计.段 += 数; 计.范围组++;
          }
        }
      } else {
        设实例偏移(项, 0);
        gl.drawArraysInstanced(gl.TRIANGLE_STRIP, 0, 4, 项.段数);
        计.绘制调用++; 计.段 += 项.段数;
      }
    }
    gl.bindVertexArray(null);
    return true;
  }

  window.矢量 = {
    可用: true,
    画布,
    设层,
    清层,
    画,
    清空,
    诊断: () => ({
      层数: 层表.size,
      顶点数: [...层表.values()].reduce((n, x) => n + x.顶点数, 0),
      字节: [...层表.values()].reduce((n, x) => n + x.容量段 * 每段浮点 * 4, 0),
      宽: 当前宽,
      高: 当前高,
      错误: gl.getError(),
      渲染器,
      计: { ...计 },
    }),
    计数: () => ({ ...计 }),
    同步: () => { if (gl) gl.finish(); },
  };
  } catch (错) {
    window.矢量 = { 可用: false, 错: String(错) };
    console.error('矢量线初始化失败', 错);
  }
})();

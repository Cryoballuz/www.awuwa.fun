(function () {
  try {
    const 画布 = document.createElement('canvas');
    const gl = 画布.getContext('webgl2', { alpha: true, antialias: true, premultipliedAlpha: false, preserveDrawingBuffer: false, depth: false, stencil: true });
    if (!gl) { window.面 = { 可用: false, 错: 'webgl2 不可用' }; return; }
    window.addEventListener('pagehide', (e) => {
      if (e.persisted) return;
      const ext = gl.getExtension('WEBGL_lose_context');
      if (ext) ext.loseContext();
    });

    const 扇顶点着色 = [
      '#version 300 es',
      'precision highp float;',
      'layout(location = 0) in vec3 a_pos;',
      'uniform mat3 u_mat;',
      'uniform float u_scale;',
      'uniform vec2 u_center;',
      'uniform vec2 u_view;',
      'uniform float u_roll;',
      'out float v_depth;',
      'void main() {',
      '  vec3 p = u_mat * a_pos;',
      '  v_depth = p.x;',
      '  vec2 q = vec2(p.y, -p.z);',
      '  float c = cos(u_roll);',
      '  float s = sin(u_roll);',
      '  q = vec2(q.x * c + q.y * s, q.y * c - q.x * s);',
      '  q = q * u_scale + u_center;',
      '  vec2 ndc = vec2(q.x / u_view.x * 2.0 - 1.0, 1.0 - q.y / u_view.y * 2.0);',
      '  gl_Position = vec4(ndc, 0.0, 1.0);',
      '}',
    ].join('\n');

    const 扇片元着色 = [
      '#version 300 es',
      'precision mediump float;',
      'in float v_depth;',
      'out vec4 outColor;',
      'void main() {',
      '  if (v_depth < 0.0) discard;',
      '  outColor = vec4(1.0);',
      '}',
    ].join('\n');

    const 盖顶点着色 = [
      '#version 300 es',
      'layout(location = 0) in vec2 a_pos;',
      'void main() { gl_Position = vec4(a_pos, 0.0, 1.0); }',
    ].join('\n');

    const 盖片元着色 = [
      '#version 300 es',
      'precision mediump float;',
      'uniform vec4 u_color;',
      'out vec4 outColor;',
      'void main() { outColor = u_color; }',
    ].join('\n');

    // 直显时球体底色必须留在面层之下；在面 GL 画布清屏后先铺一层圆盘/全屏底色。
    const 底片元着色 = [
      '#version 300 es',
      // 高倍率下球半径换算到设备像素可超过 2^16，mediump 会丢精度/溢出。
      'precision highp float;',
      'uniform vec4 u_color;',
      'uniform vec2 u_center;',
      'uniform float u_radius;',
      'uniform vec2 u_view;',
      'out vec4 outColor;',
      'void main() {',
      '  vec2 p = vec2(gl_FragCoord.x, u_view.y - gl_FragCoord.y);',
      '  float d = distance(p, u_center);',
      '  float a = 1.0 - smoothstep(u_radius - 0.75, u_radius + 0.75, d);',
      '  if (a <= 0.0) discard;',
      '  outColor = vec4(u_color.rgb, u_color.a * a);',
      '}',
    ].join('\n');

    // 经纬网用屏幕像素坐标画三角形，贴在面画布的底色与面层之间。
    const 网顶点着色 = [
      '#version 300 es',
      'layout(location = 0) in vec2 a_pos;',
      'uniform vec2 u_view;',
      'void main() {',
      '  vec2 ndc = vec2(a_pos.x / u_view.x * 2.0 - 1.0, 1.0 - a_pos.y / u_view.y * 2.0);',
      '  gl_Position = vec4(ndc, 0.0, 1.0);',
      '}',
    ].join('\n');
    const 网片元着色 = [
      '#version 300 es',
      'precision mediump float;',
      'uniform vec4 u_color;',
      'out vec4 outColor;',
      'void main() { outColor = u_color; }',
    ].join('\n');

    const 编译 = (型, 源) => {
      const s = gl.createShader(型); gl.shaderSource(s, 源); gl.compileShader(s);
      if (!gl.getShaderParameter(s, gl.COMPILE_STATUS)) throw new Error(gl.getShaderInfoLog(s));
      return s;
    };
    const 连程序 = (顶点源, 片元源) => {
      const p = gl.createProgram();
      gl.attachShader(p, 编译(gl.VERTEX_SHADER, 顶点源));
      gl.attachShader(p, 编译(gl.FRAGMENT_SHADER, 片元源));
      gl.linkProgram(p);
      if (!gl.getProgramParameter(p, gl.LINK_STATUS)) throw new Error(gl.getProgramInfoLog(p));
      return p;
    };
    const 扇程序 = 连程序(扇顶点着色, 扇片元着色);
    const 盖程序 = 连程序(盖顶点着色, 盖片元着色);
    const 底程序 = 连程序(盖顶点着色, 底片元着色);
    const 网程序 = 连程序(网顶点着色, 网片元着色);
    const 扇位置 = {
      矩阵: gl.getUniformLocation(扇程序, 'u_mat'),
      缩放: gl.getUniformLocation(扇程序, 'u_scale'),
      中心: gl.getUniformLocation(扇程序, 'u_center'),
      视: gl.getUniformLocation(扇程序, 'u_view'),
      滚转: gl.getUniformLocation(扇程序, 'u_roll'),
    };
    const 盖颜色 = gl.getUniformLocation(盖程序, 'u_color');
    const 底位置 = {
      颜色: gl.getUniformLocation(底程序, 'u_color'),
      中心: gl.getUniformLocation(底程序, 'u_center'),
      半径: gl.getUniformLocation(底程序, 'u_radius'),
      视: gl.getUniformLocation(底程序, 'u_view'),
    };
    const 网位置 = {
      颜色: gl.getUniformLocation(网程序, 'u_color'),
      视: gl.getUniformLocation(网程序, 'u_view'),
    };

    const 盖顶点 = new Float32Array([-1, -1, 1, -1, -1, 1, 1, 1]);
    const 盖Vao = gl.createVertexArray();
    gl.bindVertexArray(盖Vao);
    const 盖缓冲 = gl.createBuffer();
    gl.bindBuffer(gl.ARRAY_BUFFER, 盖缓冲);
    gl.bufferData(gl.ARRAY_BUFFER, 盖顶点, gl.STATIC_DRAW);
    gl.enableVertexAttribArray(0);
    gl.vertexAttribPointer(0, 2, gl.FLOAT, false, 8, 0);
    gl.bindVertexArray(null);

    const 网Vao = gl.createVertexArray();
    gl.bindVertexArray(网Vao);
    const 网缓冲 = gl.createBuffer();
    gl.bindBuffer(gl.ARRAY_BUFFER, 网缓冲);
    gl.enableVertexAttribArray(0);
    gl.vertexAttribPointer(0, 2, gl.FLOAT, false, 8, 0);
    gl.bindVertexArray(null);

    const 渲染器 = (() => {
      try {
        const 调 = gl.getExtension('WEBGL_debug_renderer_info');
        return String((调 && gl.getParameter(调.UNMASKED_RENDERER_WEBGL)) || gl.getParameter(gl.RENDERER) || '');
      } catch (错) { return ''; }
    })();
    const 层表 = new Map(); // id -> { vao, 缓冲, 组们, 顶点 }
    let 当前宽 = 0, 当前高 = 0;
    let 当前dpr = 1;
    let 设层次数 = 0, 跳过次数 = 0;
    let 网顶 = new Float32Array(0); // 经纬网三角顶点复用，避免每帧分配
    const 计 = { 设层: 0, 跳过: 0, 上传字节: 0, 画: 0, 画多层: 0, 画层: 0, 全屏清模板: 0, 框清模板: 0, 盖片: 0, 三角: 0, 打底: 0, 网: 0 };

    function 设层(id, 顶点, 组们) {
      设层次数++; 计.设层++;
      const 旧 = 层表.get(id);
      // 面数据缓存命中时 顶点/组们 是同一引用；此时重传纯属浪费，每帧删/建 VBO 还会造成 GPU 抖动。
      if (旧 && 旧.顶点 === 顶点 && 旧.组们 === 组们) { 跳过次数++; 计.跳过++; return; }
      if (旧) { gl.deleteBuffer(旧.缓冲); gl.deleteVertexArray(旧.vao); }
      const vao = gl.createVertexArray();
      gl.bindVertexArray(vao);
      const 缓冲 = gl.createBuffer();
      gl.bindBuffer(gl.ARRAY_BUFFER, 缓冲);
      gl.bufferData(gl.ARRAY_BUFFER, 顶点, gl.STATIC_DRAW);
      计.上传字节 += 顶点.byteLength;
      gl.enableVertexAttribArray(0);
      gl.vertexAttribPointer(0, 3, gl.FLOAT, false, 12, 0);
      gl.bindVertexArray(null);
      层表.set(id, { vao, 缓冲, 组们, 顶点, 顶点数: 顶点.length / 3 });
    }

    function 清层(id) {
      const 项 = 层表.get(id);
      if (!项) return;
      gl.deleteBuffer(项.缓冲); gl.deleteVertexArray(项.vao); 层表.delete(id);
    }

    // 统一设置视口/矩阵，并清一次颜色+模板。画多层时后续层只清模板，不再整屏清颜色。
    // 直显时在面画布清屏后先铺球体底色：它必须压在主画布之前、所有面之下。
    function 画底(参数) {
      const 底 = 参数.打底;
      if (!底 || !底.色) return;
      const dpr = 参数.dpr || 1;
      const w = Math.max(1, Math.round(参数.宽 * dpr)), h = Math.max(1, Math.round(参数.高 * dpr));
      gl.disable(gl.SCISSOR_TEST);
      gl.disable(gl.STENCIL_TEST);
      gl.disable(gl.DEPTH_TEST); gl.disable(gl.CULL_FACE);
      gl.disable(gl.BLEND);
      gl.useProgram(底程序);
      gl.uniform4f(底位置.颜色, 底.色[0], 底.色[1], 底.色[2], 底.色[3]);
      gl.uniform2f(底位置.中心, 参数.中心x * dpr, 参数.中心y * dpr);
      gl.uniform1f(底位置.半径, Math.max(0, (底.半径 || 0) * dpr));
      gl.uniform2f(底位置.视, w, h);
      gl.bindVertexArray(盖Vao);
      gl.drawArrays(gl.TRIANGLE_STRIP, 0, 4);
      gl.bindVertexArray(null);
      计.打底++;
    }

    function 画网(网, 参数) {
      const 段们 = 网 && 网.段们;
      if (!Array.isArray(段们) || !段们.length) return;
      const dpr = 参数.dpr || 1;
      const 半宽 = Math.max(0.5, (网.线宽 || 0.8) * dpr / 2);
      let 段数 = 0;
      for (const 段 of 段们) {
        if (!段 || 段.length < 2) continue;
        段数 += 段.length - 1 + (段.闭 ? 1 : 0);
      }
      if (!段数) return;
      const 需 = 段数 * 12;
      if (网顶.length < 需) 网顶 = new Float32Array(需);
      const 顶 = 网顶;
      let k = 0;
      const 加段 = (x0, y0, x1, y1) => {
        const dx = x1 - x0, dy = y1 - y0;
        const 长 = Math.hypot(dx, dy);
        if (!(长 > 1e-6)) return;
        const ux = dx / 长 * 半宽, uy = dy / 长 * 半宽;
        const px = -dy / 长 * 半宽, py = dx / 长 * 半宽;
        const ax = x0 - ux, ay = y0 - uy, bx = x1 + ux, by = y1 + uy;
        const xa = ax + px, ya = ay + py, xb = ax - px, yb = ay - py;
        const xc = bx + px, yc = by + py, xd = bx - px, yd = by - py;
        顶[k++] = xa; 顶[k++] = ya; 顶[k++] = xb; 顶[k++] = yb; 顶[k++] = xc; 顶[k++] = yc;
        顶[k++] = xb; 顶[k++] = yb; 顶[k++] = xd; 顶[k++] = yd; 顶[k++] = xc; 顶[k++] = yc;
      };
      for (const 段 of 段们) {
        if (!段 || 段.length < 2) continue;
        for (let i = 1; i < 段.length; i++) {
          const a = 段[i - 1], b = 段[i];
          if (!a || !b || !isFinite(a[0]) || !isFinite(a[1]) || !isFinite(b[0]) || !isFinite(b[1])) continue;
          加段(a[0] * dpr, a[1] * dpr, b[0] * dpr, b[1] * dpr);
        }
        if (段.闭) {
          const a = 段[段.length - 1], b = 段[0];
          if (a && b && isFinite(a[0]) && isFinite(a[1]) && isFinite(b[0]) && isFinite(b[1])) {
            加段(a[0] * dpr, a[1] * dpr, b[0] * dpr, b[1] * dpr);
          }
        }
      }
      if (!k) return;
      const w = Math.max(1, Math.round(参数.宽 * dpr)), h = Math.max(1, Math.round(参数.高 * dpr));
      gl.disable(gl.SCISSOR_TEST);
      gl.disable(gl.STENCIL_TEST);
      gl.disable(gl.DEPTH_TEST); gl.disable(gl.CULL_FACE);
      gl.enable(gl.BLEND);
      gl.blendFunc(gl.SRC_ALPHA, gl.ONE_MINUS_SRC_ALPHA);
      gl.useProgram(网程序);
      gl.uniform4f(网位置.颜色, 网.色[0], 网.色[1], 网.色[2], 网.色[3]);
      gl.uniform2f(网位置.视, w, h);
      gl.bindVertexArray(网Vao);
      gl.bindBuffer(gl.ARRAY_BUFFER, 网缓冲);
      gl.bufferData(gl.ARRAY_BUFFER, 顶.subarray(0, k), gl.DYNAMIC_DRAW);
      gl.drawArrays(gl.TRIANGLES, 0, k / 2);
      gl.bindVertexArray(null);
      gl.disable(gl.BLEND);
      计.网++;
    }

    function 备画布(参数) {
      const dpr = 参数.dpr || 1, w = Math.max(1, Math.round(参数.宽 * dpr)), h = Math.max(1, Math.round(参数.高 * dpr));
      当前dpr = dpr;
      if (画布.width !== w || 画布.height !== h) { 画布.width = w; 画布.height = h; }
      gl.viewport(0, 0, w, h);
      gl.disable(gl.SCISSOR_TEST);
      gl.disable(gl.DEPTH_TEST); gl.disable(gl.CULL_FACE);
      gl.colorMask(true, true, true, true);
      gl.stencilMask(0xff);
      gl.clearColor(0, 0, 0, 0);
      gl.clear(gl.COLOR_BUFFER_BIT | gl.STENCIL_BUFFER_BIT);
      if (参数.打底) 画底(参数);
      if (参数.网) 画网(参数.网, 参数);
      gl.useProgram(扇程序);
      gl.uniformMatrix3fv(扇位置.矩阵, false, 参数.矩阵);
      gl.uniform1f(扇位置.缩放, 参数.缩放 * dpr);
      gl.uniform2f(扇位置.中心, 参数.中心x * dpr, 参数.中心y * dpr);
      gl.uniform2f(扇位置.视, w, h);
      gl.uniform1f(扇位置.滚转, (参数.滚转 || 0) * Math.PI / 180);
    }

    // 画一层：清模板、外环累加/洞累减、盖片。颜色缓冲由调用方决定是否先清。
    function 画一层(项, 色, 透明度, 框, 组号们) {
      const 组们 = Array.isArray(组号们) ? 组号们.map((i) => 项.组们[i]).filter(Boolean) : 项.组们;
      if (!组们.length) return;
      计.画层++;
      // 上一层结束时停在盖程序；这里切回扇程序。uniform 值仍保留，不需重设。
      gl.useProgram(扇程序);
      gl.enable(gl.STENCIL_TEST);
      gl.stencilMask(0xff);
      // 只在层屏幕框内清模板/盖片。高倍率下每层只占视口一小块，29 层整屏清模板很贵。
      let 有框 = false;
      if (Array.isArray(框) && 框.length === 4) {
        const d = 当前dpr;
        const x0 = Math.max(0, Math.floor(框[0] * d) - 4);
        const y0 = Math.max(0, Math.floor(框[1] * d) - 4);
        const x1 = Math.min(画布.width, Math.ceil(框[2] * d) + 4);
        const y1 = Math.min(画布.height, Math.ceil(框[3] * d) + 4);
        if (x1 <= x0 || y1 <= y0) return;
        gl.enable(gl.SCISSOR_TEST);
        gl.scissor(x0, 画布.height - y1, x1 - x0, y1 - y0);
        有框 = true;
      }
      if (!有框) { gl.disable(gl.SCISSOR_TEST); 计.全屏清模板++; }
      else 计.框清模板++;
      for (const g of 组们) {
        计.三角 += (g.外.数 || 0) / 3;
        for (const h of g.洞 || []) 计.三角 += (h.数 || 0) / 3;
      }
      // 同一层所有面组共用一个填充色：一次清模板 + 外环累加、洞累减 + 一次盖片。
      // 不能用 XOR：球面投影后相邻大三角形的直边会互相盖住，XOR 会把重叠区抵消成洞。
      gl.bindVertexArray(项.vao);
      gl.clear(gl.STENCIL_BUFFER_BIT);
      gl.disable(gl.BLEND);
      gl.colorMask(false, false, false, false);
      gl.stencilFunc(gl.ALWAYS, 0, 0xff);
      gl.stencilOp(gl.KEEP, gl.KEEP, gl.INCR);
      for (const g of 组们) gl.drawArrays(gl.TRIANGLES, g.外.起, g.外.数);
      gl.stencilOp(gl.KEEP, gl.KEEP, gl.DECR);
      for (const g of 组们) for (const h of g.洞) gl.drawArrays(gl.TRIANGLES, h.起, h.数);
      gl.colorMask(true, true, true, true);
      gl.enable(gl.BLEND);
      gl.blendFunc(gl.SRC_ALPHA, gl.ONE_MINUS_SRC_ALPHA);
      gl.useProgram(盖程序);
      gl.stencilFunc(gl.NOTEQUAL, 0, 0xff);
      gl.stencilOp(gl.KEEP, gl.KEEP, gl.KEEP);
      gl.uniform4f(盖颜色, 色[0], 色[1], 色[2], 透明度);
      gl.bindVertexArray(盖Vao);
      gl.drawArrays(gl.TRIANGLE_STRIP, 0, 4);
      计.盖片++;
      gl.bindVertexArray(null);
      gl.disable(gl.STENCIL_TEST);
      gl.disable(gl.BLEND);
      if (有框) gl.disable(gl.SCISSOR_TEST);
    }

    function 画(id, 色, 透明度, 参数, 框, 组号们) {
      计.画++;
      const 项 = 层表.get(id);
      if (!项 || !项.组们.length) return false;
      备画布(参数);
      画一层(项, 色, 透明度, 框, 组号们);
      return true;
    }

    // 把连续的面层合到同一张 GL 画布：只清一次色缓冲，最后整屏合成一次。
    // 逐层仍清模板并单独盖片，层序、透明度、洞的语义与逐层 画() 相同。
    function 画多层(层们, 参数) {
      计.画多层++;
      if (!Array.isArray(层们) || !层们.length) return false;
      const 有效 = [];
      for (const 项 of 层们) {
        if (!项) continue;
        const 层项 = 层表.get(项.id);
        if (!层项 || !层项.组们.length) continue;
        有效.push({ 层项, 色: 项.色, 透明度: 项.透明度, 框: 项.框, 组号们: 项.组号们 });
      }
      if (!有效.length) return false;
      备画布(参数);
      for (const 项 of 有效) 画一层(项.层项, 项.色, 项.透明度, 项.框, 项.组号们);
      return true;
    }

    // 没有面可画时也要清掉上一帧并保留球体底色（直显层是常驻 DOM 画布）。
    function 清空(参数) {
      if (!参数) return false;
      备画布(参数);
      return true;
    }

    function 诊断() {
      let 组数 = 0, 顶点数 = 0;
      for (const 项 of 层表.values()) { 组数 += 项.组们.length; 顶点数 += 项.顶点数; }
      return { 层数: 层表.size, 组数, 顶点数, 字节: 顶点数 * 12, 设层次数, 跳过次数, 宽: 画布.width, 高: 画布.height, 错误: gl.getError(), 渲染器, 计: { ...计 } };
    }
    const 同步 = () => { if (gl) gl.finish(); };

    window.面 = { 可用: true, 画布, 设层, 清层, 画, 画多层, 清空, 诊断, 同步, 计数: () => ({ ...计 }) };
  } catch (错) {
    console.error('面.js 初始化失败', 错);
    window.面 = { 可用: false, 错: String(错) };
  }
})();
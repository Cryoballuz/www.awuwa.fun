// GPU 图片层：把普通图片按网格贴到球面，网格和纹理只上传一次；
// 每帧只改矩阵/缩放/滚转 uniform，不再逐格 clip+drawImage。
(function () {
  try {
    const 画布 = document.createElement('canvas');
    const gl = 画布.getContext('webgl2', { alpha: true, antialias: true, premultipliedAlpha: false, preserveDrawingBuffer: false, depth: false });
    if (!gl) { window.图片 = { 可用: false, 错: 'webgl2 不可用' }; return; }
    const 渲染器 = (() => {
      try {
        const 调 = gl.getExtension('WEBGL_debug_renderer_info');
        return String((调 && gl.getParameter(调.UNMASKED_RENDERER_WEBGL)) || gl.getParameter(gl.RENDERER) || '');
      } catch (错) { return ''; }
    })();
    const 计 = { 设图: 0, 纹理上传字节: 0, 设网格: 0, 网格上传字节: 0, 画: 0, 提交层: 0, 绘制调用: 0, 清色: 0, 画布调整: 0 };
    window.addEventListener('pagehide', (e) => {
      if (e.persisted) return;
      const ext = gl.getExtension('WEBGL_lose_context');
      if (ext) ext.loseContext();
    });

    const 顶点着色 = `#version 300 es
precision highp float;
layout(location = 0) in vec3 a_pos;
layout(location = 1) in vec2 a_uv;
uniform mat3 u_mat;
uniform float u_scale;
uniform vec2 u_center;
uniform vec2 u_view;
uniform float u_roll;
out vec2 v_uv;
out float v_depth;
void main() {
  vec3 p = u_mat * a_pos;
  v_depth = p.x;
  vec2 q = vec2(p.y, -p.z);
  float c = cos(u_roll);
  float s = sin(u_roll);
  q = vec2(q.x * c + q.y * s, q.y * c - q.x * s);
  q = q * u_scale + u_center;
  gl_Position = vec4(q.x / u_view.x * 2.0 - 1.0, 1.0 - q.y / u_view.y * 2.0, 0.0, 1.0);
  v_uv = a_uv;
}
`;

    const 片元着色 = `#version 300 es
precision mediump float;
in vec2 v_uv;
in float v_depth;
uniform sampler2D u_tex;
uniform float u_alpha;
uniform float u_bright;
out vec4 outColor;
void main() {
  if (v_depth <= 0.0) discard;
  vec4 c = texture(u_tex, v_uv);
  outColor = vec4(c.rgb * u_bright, c.a * u_alpha);
}
`;

    const 编译 = (型, 源) => {
      const s = gl.createShader(型); gl.shaderSource(s, 源); gl.compileShader(s);
      if (!gl.getShaderParameter(s, gl.COMPILE_STATUS)) throw new Error(gl.getShaderInfoLog(s));
      return s;
    };
    const 程序 = gl.createProgram();
    gl.attachShader(程序, 编译(gl.VERTEX_SHADER, 顶点着色));
    gl.attachShader(程序, 编译(gl.FRAGMENT_SHADER, 片元着色));
    gl.linkProgram(程序);
    if (!gl.getProgramParameter(程序, gl.LINK_STATUS)) throw new Error(gl.getProgramInfoLog(程序));
    const 位置 = {
      矩阵: gl.getUniformLocation(程序, 'u_mat'),
      缩放: gl.getUniformLocation(程序, 'u_scale'),
      中心: gl.getUniformLocation(程序, 'u_center'),
      视: gl.getUniformLocation(程序, 'u_view'),
      滚转: gl.getUniformLocation(程序, 'u_roll'),
      纹理: gl.getUniformLocation(程序, 'u_tex'),
      透明: gl.getUniformLocation(程序, 'u_alpha'),
      明度: gl.getUniformLocation(程序, 'u_bright'),
    };

    const 网格表 = new Map(); // id -> { vao, 索引数, 签 }
    const 图表 = new Map();   // id -> { tex, 图 }
    let 当前宽 = 0, 当前高 = 0;

    function 设图(id, 图) {
      计.设图++;
      if (!图) return false;
      const 旧 = 图表.get(id);
      if (旧 && 旧.图 === 图) return true;
      if (旧) gl.deleteTexture(旧.tex);
      const tex = gl.createTexture();
      gl.bindTexture(gl.TEXTURE_2D, tex);
      gl.pixelStorei(gl.UNPACK_FLIP_Y_WEBGL, true);
      gl.texParameteri(gl.TEXTURE_2D, gl.TEXTURE_WRAP_S, gl.CLAMP_TO_EDGE);
      gl.texParameteri(gl.TEXTURE_2D, gl.TEXTURE_WRAP_T, gl.CLAMP_TO_EDGE);
      gl.texParameteri(gl.TEXTURE_2D, gl.TEXTURE_MIN_FILTER, gl.LINEAR);
      gl.texParameteri(gl.TEXTURE_2D, gl.TEXTURE_MAG_FILTER, gl.LINEAR);
      gl.texImage2D(gl.TEXTURE_2D, 0, gl.RGBA, gl.RGBA, gl.UNSIGNED_BYTE, 图);
      计.纹理上传字节 += (图.width || 0) * (图.height || 0) * 4;
      gl.pixelStorei(gl.UNPACK_FLIP_Y_WEBGL, false);
      图表.set(id, { tex, 图 });
      return true;
    }

    function 设网格(id, 顶点, 索引) {
      计.设网格++;
      const 旧 = 网格表.get(id);
      if (旧) {
        gl.deleteBuffer(旧.缓冲); gl.deleteBuffer(旧.索引缓冲); gl.deleteVertexArray(旧.vao);
      }
      const vao = gl.createVertexArray();
      gl.bindVertexArray(vao);
      const 缓冲 = gl.createBuffer();
      gl.bindBuffer(gl.ARRAY_BUFFER, 缓冲);
      gl.bufferData(gl.ARRAY_BUFFER, 顶点, gl.STATIC_DRAW);
      计.网格上传字节 += 顶点.byteLength + 索引.byteLength;
      gl.enableVertexAttribArray(0);
      gl.vertexAttribPointer(0, 3, gl.FLOAT, false, 20, 0);
      gl.enableVertexAttribArray(1);
      gl.vertexAttribPointer(1, 2, gl.FLOAT, false, 20, 12);
      const 索引缓冲 = gl.createBuffer();
      gl.bindBuffer(gl.ELEMENT_ARRAY_BUFFER, 索引缓冲);
      gl.bufferData(gl.ELEMENT_ARRAY_BUFFER, 索引, gl.STATIC_DRAW);
      gl.bindVertexArray(null);
      网格表.set(id, { vao, 缓冲, 索引缓冲, 索引数: 索引.length });
    }

    function 清层(id) {
      const 项 = 网格表.get(id);
      if (项) { gl.deleteBuffer(项.缓冲); gl.deleteBuffer(项.索引缓冲); gl.deleteVertexArray(项.vao); 网格表.delete(id); }
      const 图 = 图表.get(id);
      if (图) { gl.deleteTexture(图.tex); 图表.delete(id); }
    }

    function 画(项们, 参数) {
      计.画++;
      let 有 = false;
      for (const 项 of 项们) if (图表.has(项.id) && 网格表.has(项.id)) { 有 = true; break; }
      if (!有) return false;
      const w = Math.max(1, Math.round(参数.宽 * 参数.dpr));
      const h = Math.max(1, Math.round(参数.高 * 参数.dpr));
      if (w !== 当前宽 || h !== 当前高) {
        画布.width = w; 画布.height = h; 当前宽 = w; 当前高 = h;
        计.画布调整++;
      }
      gl.viewport(0, 0, w, h);
      gl.disable(gl.DEPTH_TEST); gl.disable(gl.CULL_FACE);
      gl.enable(gl.BLEND); gl.blendFunc(gl.SRC_ALPHA, gl.ONE_MINUS_SRC_ALPHA);
      gl.clearColor(0, 0, 0, 0); gl.clear(gl.COLOR_BUFFER_BIT);
      计.清色++;
      gl.useProgram(程序);
      gl.uniformMatrix3fv(位置.矩阵, false, 参数.矩阵);
      gl.uniform1f(位置.缩放, 参数.缩放 * 参数.dpr);
      gl.uniform2f(位置.中心, 参数.中心x * 参数.dpr, 参数.中心y * 参数.dpr);
      gl.uniform2f(位置.视, w, h);
      gl.uniform1f(位置.滚转, (参数.滚转 || 0) * Math.PI / 180);
      gl.uniform1i(位置.纹理, 0);
      gl.activeTexture(gl.TEXTURE0);
      for (const 项 of 项们) {
        const 图 = 图表.get(项.id), 网格 = 网格表.get(项.id);
        if (!图 || !网格) continue;
        计.提交层++;
        gl.uniform1f(位置.透明, 项.alpha == null ? 1 : 项.alpha);
        gl.uniform1f(位置.明度, 项.明度 == null ? 1 : 项.明度);
        gl.bindTexture(gl.TEXTURE_2D, 图.tex);
        gl.bindVertexArray(网格.vao);
        gl.drawElements(gl.TRIANGLES, 网格.索引数, gl.UNSIGNED_INT, 0);
        计.绘制调用++;
      }
      gl.bindVertexArray(null);
      return true;
    }

    // 图片层没有分块：一张图就是一个 RGBA 纹理，显存约 宽×高×4。
    function 资源统计() {
      const 项 = [];
      let 纹理像素 = 0;
      for (const [id, 项图] of 图表) {
        const 图 = 项图.图;
        const 宽 = 图 && (图.naturalWidth || 图.width) || 0;
        const 高 = 图 && (图.naturalHeight || 图.height) || 0;
        const 像素 = 宽 * 高;
        纹理像素 += 像素;
        项.push({ id, 宽, 高, 估计MB: +(像素 * 4 / 1048576).toFixed(1) });
      }
      return {
        项, 图数: 图表.size, 纹理像素,
        估计MB: +(纹理像素 * 4 / 1048576).toFixed(1),
        画布宽: 当前宽, 画布高: 当前高,
        错误: gl.getError(),
        渲染器,
        计: { ...计 },
      };
    }

    window.图片 = {
      可用: true,
      画布,
      设图,
      设网格,
      清层,
      画,
      资源: 资源统计,
      诊断: () => ({ 层数: 网格表.size, 图数: 图表.size, 宽: 当前宽, 高: 当前高, 错误: gl.getError(), 渲染器, 计: { ...计 } }),
      计数: () => ({ ...计 }),
      同步: () => { if (gl) gl.finish(); },
    };
  } catch (错) {
    window.图片 = { 可用: false, 错: String(错) };
    console.error('图片层初始化失败', 错);
  }
})();

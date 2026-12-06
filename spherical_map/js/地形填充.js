(function () {
  try {
    let 画布 = document.getElementById('地形填充画布');
    if (!画布) {
      画布 = document.createElement('canvas');
      画布.id = '地形填充画布';
      const 舞台 = document.querySelector('.舞台');
      const 前 = document.getElementById('地形画布');
      if (舞台) 舞台.insertBefore(画布, 前 || null);
    }
    画布.setAttribute('aria-hidden', 'true');
    画布.style.position = 'absolute';
    画布.style.inset = '0';
    画布.style.display = 'block';
    画布.style.width = '100%';
    画布.style.height = '100%';
    画布.style.pointerEvents = 'none';
    画布.style.background = 'transparent';
    画布.style.visibility = 'hidden';

    const gl = 画布.getContext('webgl2', {
      alpha: true, antialias: true, premultipliedAlpha: false,
      preserveDrawingBuffer: false, depth: false, stencil: false,
    });
    if (!gl) { window.地形填充GL = { 可用: false, 错: 'webgl2 不可用' }; return; }
    window.addEventListener('pagehide', (e) => {
      if (e.persisted) return;
      const ext = gl.getExtension('WEBGL_lose_context');
      if (ext) ext.loseContext();
    });

    const 顶点着色 = [
      '#version 300 es',
      'precision highp float;',
      'layout(location = 0) in vec3 a_pos;',
      'layout(location = 1) in vec3 a_color;',
      'uniform mat3 u_mat;',
      'uniform float u_scale;',
      'uniform vec2 u_center;',
      'uniform vec2 u_view;',
      'uniform float u_roll;',
      'out vec3 v_color;',
      'out float v_depth;',
      'void main() {',
      '  vec3 p = u_mat * a_pos;',
      '  v_depth = p.x;',
      '  v_color = a_color;',
      '  vec2 q = vec2(p.y, -p.z);',
      '  float c = cos(u_roll);',
      '  float s = sin(u_roll);',
      '  q = vec2(q.x * c + q.y * s, q.y * c - q.x * s);',
      '  q = q * u_scale + u_center;',
      '  vec2 ndc = vec2(q.x / u_view.x * 2.0 - 1.0, 1.0 - q.y / u_view.y * 2.0);',
      '  gl_Position = vec4(ndc, 0.0, 1.0);',
      '}',
    ].join('\n');

    const 片元着色 = [
      '#version 300 es',
      'precision mediump float;',
      'in vec3 v_color;',
      'in float v_depth;',
      'out vec4 outColor;',
      'void main() {',
      '  if (v_depth < 0.0) discard;',
      '  outColor = vec4(v_color, 1.0);',
      '}',
    ].join('\n');

    const 编译 = (型, 源) => {
      const s = gl.createShader(型);
      gl.shaderSource(s, 源);
      gl.compileShader(s);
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
    };

    const 顶点Vao = gl.createVertexArray();
    const 顶点缓冲 = gl.createBuffer();
    gl.bindVertexArray(顶点Vao);
    gl.bindBuffer(gl.ARRAY_BUFFER, 顶点缓冲);
    gl.enableVertexAttribArray(0);
    gl.vertexAttribPointer(0, 3, gl.FLOAT, false, 24, 0);
    gl.enableVertexAttribArray(1);
    gl.vertexAttribPointer(1, 3, gl.FLOAT, false, 24, 12);
    gl.bindVertexArray(null);
    gl.bindBuffer(gl.ARRAY_BUFFER, null);

    let 顶点数 = 0;
    let 当前dpr = 0;
    let 已清 = false;

    function 备画布(参数) {
      const dpr = 参数.dpr || 1;
      const w = Math.max(1, Math.round(参数.宽 * dpr));
      const h = Math.max(1, Math.round(参数.高 * dpr));
      当前dpr = dpr;
      if (画布.width !== w || 画布.height !== h) {
        画布.width = w;
        画布.height = h;
      }
      gl.viewport(0, 0, w, h);
      gl.disable(gl.DEPTH_TEST);
      gl.disable(gl.CULL_FACE);
      gl.disable(gl.STENCIL_TEST);
      gl.disable(gl.BLEND);
      gl.colorMask(true, true, true, true);
      gl.clearColor(0, 0, 0, 0);
      gl.clear(gl.COLOR_BUFFER_BIT);
      已清 = true;
    }

    function 设顶点(数组) {
      const 数 = 数组 && 数组.length ? 数组.length : 0;
      顶点数 = Math.floor(数 / 6);
      if (!顶点数) return;
      gl.bindBuffer(gl.ARRAY_BUFFER, 顶点缓冲);
      gl.bufferData(gl.ARRAY_BUFFER, 数组, gl.DYNAMIC_DRAW);
      gl.bindBuffer(gl.ARRAY_BUFFER, null);
    }

    function 画(参数) {
      if (!参数) return false;
      备画布(参数);
      if (!顶点数) return true;
      gl.useProgram(程序);
      gl.uniformMatrix3fv(位置.矩阵, false, 参数.矩阵);
      gl.uniform1f(位置.缩放, 参数.缩放 * 当前dpr);
      gl.uniform2f(位置.中心, 参数.中心x * 当前dpr, 参数.中心y * 当前dpr);
      gl.uniform2f(位置.视, 画布.width, 画布.height);
      gl.uniform1f(位置.滚转, (参数.滚转 || 0) * Math.PI / 180);
      gl.bindVertexArray(顶点Vao);
      gl.drawArrays(gl.TRIANGLES, 0, 顶点数);
      gl.bindVertexArray(null);
      return true;
    }

    function 清(参数) {
      if (!参数) return false;
      备画布(参数);
      return true;
    }

    function 设可见(可见) {
      const 值 = 可见 ? 'visible' : 'hidden';
      if (画布.style.visibility !== 值) 画布.style.visibility = 值;
    }

    function 设透明(值) {
      const 数 = Math.max(0, Math.min(1, Number(值)));
      画布.style.opacity = String(isFinite(数) ? 数 : 1);
    }

    window.地形填充GL = {
      可用: true,
      画布,
      设顶点,
      画,
      清,
      设可见,
      设透明,
      顶点计数: () => 顶点数,
      诊断: () => ({
        顶点数,
        dpr: 当前dpr,
        宽: 画布.width,
        高: 画布.height,
        已清,
      }),
    };
  } catch (错) {
    window.地形填充GL = { 可用: false, 错: String(错) };
  }
})();

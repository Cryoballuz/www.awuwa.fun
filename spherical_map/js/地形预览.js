/* 地图工具 · 实际高程预览 WebGL 叠加层
 *
 * 只负责把 Worker 生成的等距圆柱高程贴图铺到当前投影上：球面用固定球网格 + 旋转 uniform，
 * 平面投影按当前视图重建轻量网格顶点。纹理建好后转动地球仪不重算、不重绘 H3 格。
 */
(function (全局) {
  'use strict';
  let 画布 = null, gl = null;
  let 球程序 = null, 平程序 = null, 球网格 = null, 平网格 = null;
  let 贴图 = null, 有图 = false, 贴图宽 = 0, 贴图高 = 0;
  const 列数 = 240, 行数 = 120;

  const 球顶点 = `
attribute vec3 a_pos;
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
  v_uv = a_uv;
  v_z = p.x;
  float c = cos(u_roll), s = sin(u_roll);
  vec2 plane = vec2(p.y, -p.z);
  vec2 r = vec2(plane.x * c + plane.y * s, plane.y * c - plane.x * s);
  vec2 q = r * u_scale + u_center;
  gl_Position = vec4(q.x / u_view.x * 2.0 - 1.0, 1.0 - q.y / u_view.y * 2.0, 0.0, 1.0);
}`;
  const 球片元 = `
precision mediump float;
uniform sampler2D u_tex;
varying vec2 v_uv;
varying float v_z;
void main() {
  if (v_z <= 0.0) discard;
  gl_FragColor = texture2D(u_tex, v_uv);
}`;
  const 平顶点 = `
attribute vec2 a_pos;
attribute vec2 a_uv;
uniform vec2 u_view;
varying vec2 v_uv;
void main() {
  v_uv = a_uv;
  gl_Position = vec4(a_pos.x / u_view.x * 2.0 - 1.0, 1.0 - a_pos.y / u_view.y * 2.0, 0.0, 1.0);
}`;
  const 平片元 = `
precision mediump float;
uniform sampler2D u_tex;
varying vec2 v_uv;
void main() {
  gl_FragColor = texture2D(u_tex, v_uv);
}`;

  function 编译(类型, 源) {
    const s = gl.createShader(类型);
    gl.shaderSource(s, 源);
    gl.compileShader(s);
    if (!gl.getShaderParameter(s, gl.COMPILE_STATUS)) throw new Error('地形预览着色器编译失败：' + gl.getShaderInfoLog(s));
    return s;
  }
  function 建程序(v源, f源) {
    const p = gl.createProgram();
    gl.attachShader(p, 编译(gl.VERTEX_SHADER, v源));
    gl.attachShader(p, 编译(gl.FRAGMENT_SHADER, f源));
    gl.linkProgram(p);
    if (!gl.getProgramParameter(p, gl.LINK_STATUS)) throw new Error('地形预览着色器链接失败：' + gl.getProgramInfoLog(p));
    return p;
  }

  function 初始化(画布元素) {
    if (gl) return true;
    画布 = 画布元素;
    if (!画布) return false;
    gl = 画布.getContext('webgl2', { premultipliedAlpha: false, alpha: true, antialias: true, preserveDrawingBuffer: true })
      || 画布.getContext('webgl', { premultipliedAlpha: false, alpha: true, antialias: true, preserveDrawingBuffer: true });
    if (!gl) return false;
    try {
      球程序 = 建程序(球顶点, 球片元);
      平程序 = 建程序(平顶点, 平片元);
    } catch (错) {
      console.error(错);
      gl = null;
      return false;
    }
    gl.disable(gl.DEPTH_TEST);
    gl.disable(gl.CULL_FACE);
    gl.disable(gl.BLEND);
    建球网格();
    建平网格();
    return true;
  }

  function 建球网格() {
    const 点 = [], 索引 = [];
    const 宽 = 列数 + 1, 高 = 行数 + 1;
    for (let j = 0; j < 高; j++) {
      const lat = -90 + j * 180 / 行数;
      const p = lat * Math.PI / 180;
      const cp = Math.cos(p), sp = Math.sin(p);
      for (let i = 0; i < 宽; i++) {
        const lon = -180 + i * 360 / 列数;
        const l = lon * Math.PI / 180;
        点.push(cp * Math.cos(l), cp * Math.sin(l), sp, i / 列数, j / 行数);
      }
    }
    for (let j = 0; j < 行数; j++) {
      for (let i = 0; i < 列数; i++) {
        const a = j * 宽 + i, b = a + 1, c = a + 宽, d = c + 1;
        索引.push(a, c, b, b, c, d);
      }
    }
    const 点缓 = gl.createBuffer();
    gl.bindBuffer(gl.ARRAY_BUFFER, 点缓);
    gl.bufferData(gl.ARRAY_BUFFER, new Float32Array(点), gl.STATIC_DRAW);
    const 索缓 = gl.createBuffer();
    gl.bindBuffer(gl.ELEMENT_ARRAY_BUFFER, 索缓);
    gl.bufferData(gl.ELEMENT_ARRAY_BUFFER, new Uint16Array(索引), gl.STATIC_DRAW);
    球网格 = { 点缓, 索缓, 点数: 宽 * 高, 索引数: 索引.length };
  }

  function 建平网格() {
    const 宽 = 列数 + 1, 高 = 行数 + 1;
    const 顶点数 = 宽 * 高;
    const 位置 = new Float32Array(顶点数 * 2);
    const uv = new Float32Array(顶点数 * 2);
    for (let j = 0; j < 高; j++) {
      const v = j / 行数;
      for (let i = 0; i < 宽; i++) {
        const k = (j * 宽 + i) * 2;
        uv[k] = i / 列数; uv[k + 1] = v;
      }
    }
    const 索引 = new Uint16Array(列数 * 行数 * 6);
    let o = 0;
    for (let j = 0; j < 行数; j++) {
      for (let i = 0; i < 列数; i++) {
        const a = j * 宽 + i, b = a + 1, c = a + 宽, d = c + 1;
        索引[o++] = a; 索引[o++] = c; 索引[o++] = b;
        索引[o++] = b; 索引[o++] = c; 索引[o++] = d;
      }
    }
    const 点缓 = gl.createBuffer();
    gl.bindBuffer(gl.ARRAY_BUFFER, 点缓);
    gl.bufferData(gl.ARRAY_BUFFER, 位置, gl.DYNAMIC_DRAW);
    const uv缓 = gl.createBuffer();
    gl.bindBuffer(gl.ARRAY_BUFFER, uv缓);
    gl.bufferData(gl.ARRAY_BUFFER, uv, gl.STATIC_DRAW);
    const 索缓 = gl.createBuffer();
    gl.bindBuffer(gl.ELEMENT_ARRAY_BUFFER, 索缓);
    gl.bufferData(gl.ELEMENT_ARRAY_BUFFER, 索引, gl.STATIC_DRAW);
    平网格 = { 点缓, uv缓, 索缓, 位置, 点数: 顶点数, 索引数: 索引.length };
  }

  function 设图(宽, 高, 数据) {
    if (!gl) return false;
    if (!贴图) {
      贴图 = gl.createTexture();
      gl.bindTexture(gl.TEXTURE_2D, 贴图);
      gl.texParameteri(gl.TEXTURE_2D, gl.TEXTURE_MIN_FILTER, gl.LINEAR);
      gl.texParameteri(gl.TEXTURE_2D, gl.TEXTURE_MAG_FILTER, gl.LINEAR);
      gl.texParameteri(gl.TEXTURE_2D, gl.TEXTURE_WRAP_S, gl.CLAMP_TO_EDGE);
      gl.texParameteri(gl.TEXTURE_2D, gl.TEXTURE_WRAP_T, gl.CLAMP_TO_EDGE);
    }
    if (!宽 || !高 || !数据 || 数据.length < 宽 * 高 * 4) return false;
    gl.bindTexture(gl.TEXTURE_2D, 贴图);
    gl.pixelStorei(gl.UNPACK_ALIGNMENT, 1);
    gl.texImage2D(gl.TEXTURE_2D, 0, gl.RGBA, 宽, 高, 0, gl.RGBA, gl.UNSIGNED_BYTE, new Uint8Array(数据.buffer, 数据.byteOffset, 宽 * 高 * 4));
    贴图宽 = 宽; 贴图高 = 高; 有图 = true;
    return true;
  }

  function 清空() {
    有图 = false;
    if (画布) 画布.style.display = 'none';
  }

  function 清画布() {
    if (!gl) return;
    gl.viewport(0, 0, 画布.width, 画布.height);
    gl.clearColor(0, 0, 0, 0);
    gl.clear(gl.COLOR_BUFFER_BIT);
  }

  function 画球(矩阵列, 缩放, 中心x, 中心y, 视宽, 视高, 转角) {
    if (!gl || !画布) return;
    画布.style.display = 'block';
    清画布();
    if (!有图) return;
    gl.useProgram(球程序);
    gl.uniformMatrix3fv(gl.getUniformLocation(球程序, 'u_mat'), false, 矩阵列);
    gl.uniform1f(gl.getUniformLocation(球程序, 'u_scale'), 缩放);
    gl.uniform2f(gl.getUniformLocation(球程序, 'u_center'), 中心x, 中心y);
    gl.uniform2f(gl.getUniformLocation(球程序, 'u_view'), 视宽, 视高);
    gl.uniform1f(gl.getUniformLocation(球程序, 'u_roll'), (转角 || 0) * Math.PI / 180);
    gl.uniform1i(gl.getUniformLocation(球程序, 'u_tex'), 0);
    gl.activeTexture(gl.TEXTURE0);
    gl.bindTexture(gl.TEXTURE_2D, 贴图);
    const 址 = gl.getAttribLocation(球程序, 'a_pos');
    const uv址 = gl.getAttribLocation(球程序, 'a_uv');
    gl.bindBuffer(gl.ARRAY_BUFFER, 球网格.点缓);
    gl.enableVertexAttribArray(址);
    gl.vertexAttribPointer(址, 3, gl.FLOAT, false, 5 * 4, 0);
    gl.enableVertexAttribArray(uv址);
    gl.vertexAttribPointer(uv址, 2, gl.FLOAT, false, 5 * 4, 3 * 4);
    gl.bindBuffer(gl.ELEMENT_ARRAY_BUFFER, 球网格.索缓);
    gl.drawElements(gl.TRIANGLES, 球网格.索引数, gl.UNSIGNED_SHORT, 0);
  }

  function 画平(投影函数, 视宽, 视高) {
    if (!gl || !画布) return;
    画布.style.display = 'block';
    清画布();
    if (!有图) return;
    const 宽 = 列数 + 1, 高 = 行数 + 1;
    const 位置 = 平网格.位置;
    let k = 0;
    for (let j = 0; j < 高; j++) {
      const lat = -90 + j * 180 / 行数;
      for (let i = 0; i < 宽; i++) {
        const lon = -180 + i * 360 / 列数;
        let p = null;
        try { p = 投影函数(lon, lat); } catch (错) { p = null; }
        if (p && isFinite(p[0]) && isFinite(p[1])) { 位置[k] = p[0]; 位置[k + 1] = p[1]; }
        else { 位置[k] = -1e6; 位置[k + 1] = -1e6; }
        k += 2;
      }
    }
    gl.useProgram(平程序);
    gl.uniform2f(gl.getUniformLocation(平程序, 'u_view'), 视宽, 视高);
    gl.uniform1i(gl.getUniformLocation(平程序, 'u_tex'), 0);
    gl.activeTexture(gl.TEXTURE0);
    gl.bindTexture(gl.TEXTURE_2D, 贴图);
    const 址 = gl.getAttribLocation(平程序, 'a_pos');
    const uv址 = gl.getAttribLocation(平程序, 'a_uv');
    gl.bindBuffer(gl.ARRAY_BUFFER, 平网格.点缓);
    gl.bufferSubData(gl.ARRAY_BUFFER, 0, 位置);
    gl.enableVertexAttribArray(址);
    gl.vertexAttribPointer(址, 2, gl.FLOAT, false, 0, 0);
    gl.bindBuffer(gl.ARRAY_BUFFER, 平网格.uv缓);
    gl.enableVertexAttribArray(uv址);
    gl.vertexAttribPointer(uv址, 2, gl.FLOAT, false, 0, 0);
    gl.bindBuffer(gl.ELEMENT_ARRAY_BUFFER, 平网格.索缓);
    gl.drawElements(gl.TRIANGLES, 平网格.索引数, gl.UNSIGNED_SHORT, 0);
  }

  function 隐藏() {
    if (画布) 画布.style.display = 'none';
  }
  function 可用() { return !!gl; }

  全局.地形预览 = { 初始化, 设图, 清空, 画球, 画平, 隐藏, 可用, 贴图: () => (有图 ? [贴图宽, 贴图高] : null) };
})(typeof window !== 'undefined' ? window : globalThis);

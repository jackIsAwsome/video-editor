// ── Text3D effect: offscreen 3D render + composite ──
(function() {
  // ── Text bitmap helpers ─────────────────────────────
  function renderTextBitmap(text, font, size) {
    const c = document.createElement('canvas');
    c.width = size; c.height = size;
    const ctx = c.getContext('2d');
    ctx.fillStyle = '#fff';
    ctx.font = 'bold ' + (size * 0.75) + 'px ' + font;
    ctx.textAlign = 'center';
    ctx.textBaseline = 'middle';
    ctx.fillText(text, size / 2, size / 2);
    return ctx.getImageData(0, 0, size, size);
  }

  // ── Mesh builder ────────────────────────────────────
  function buildMesh(text, font, depth, res) {
    const img = renderTextBitmap(text, font, 256);
    const alpha = new Float32Array(res * res);
    for (let y = 0; y < res; y++) {
      for (let x = 0; x < res; x++) {
        const px = Math.min(Math.round(x / (res - 1) * 255), 255);
        const py = Math.min(Math.round(y / (res - 1) * 255), 255);
        alpha[y * res + x] = img.data[(py * 256 + px) * 4 + 3] / 255;
      }
    }
    function a(x, y) { return (x >= 0 && x < res && y >= 0 && y < res) ? alpha[y * res + x] : 0; }

    const filled = new Uint8Array((res - 1) * (res - 1));
    for (let y = 0; y < res - 1; y++) {
      for (let x = 0; x < res - 1; x++) {
        const cx = (a(x, y) + a(x + 1, y) + a(x, y + 1) + a(x + 1, y + 1)) / 4;
        filled[y * (res - 1) + x] = cx >= 0.5 ? 1 : 0;
      }
    }

    function vx(x) { return (x / (res - 1)) * 2 - 1; }
    function vy(y) { return 1 - (y / (res - 1)) * 2; }

    const pos = [], idx = [];
    const hz = depth / 2;
    let vi = 0;

    for (let cy = 0; cy < res - 1; cy++) {
      for (let cx = 0; cx < res - 1; cx++) {
        if (!filled[cy * (res - 1) + cx]) continue;

        const x0 = vx(cx), x1 = vx(cx + 1);
        const y0 = vy(cy), y1 = vy(cy + 1);

        // Front quad (normal +z, CCW facing viewer)
        pos.push(x0, y0,  hz,  x1, y0,  hz,  x1, y1,  hz,  x0, y1,  hz);
        idx.push(vi, vi+1, vi+2, vi, vi+2, vi+3); vi += 4;

        // Back quad (normal -z, CW from front = CCW from back)
        pos.push(x0, y0, -hz,  x1, y0, -hz,  x1, y1, -hz,  x0, y1, -hz);
        idx.push(vi, vi+2, vi+1, vi, vi+3, vi+2); vi += 4;

        // Side walls — only draw if neighbor cell is empty
        const edges = [
          { ncy: cy-1, ncx: cx,   fx1: x0, fy1: y0, fx2: x1, fy2: y0 },
          { ncy: cy,   ncx: cx+1, fx1: x1, fy1: y0, fx2: x1, fy2: y1 },
          { ncy: cy+1, ncx: cx,   fx1: x1, fy1: y1, fx2: x0, fy2: y1 },
          { ncy: cy,   ncx: cx-1, fx1: x0, fy1: y1, fx2: x0, fy2: y0 },
        ];
        edges.forEach(e => {
          const nbr = (e.ncx >= 0 && e.ncx < res-1 && e.ncy >= 0 && e.ncy < res-1)
            ? filled[e.ncy * (res - 1) + e.ncx] : 0;
          if (nbr) return;
          pos.push(e.fx1, e.fy1, hz,  e.fx2, e.fy2, hz,  e.fx2, e.fy2, -hz,  e.fx1, e.fy1, -hz);
          idx.push(vi, vi+2, vi+1, vi, vi+3, vi+2); vi += 4;
        });
      }
    }

    return {
      vertices: new Float32Array(pos),
      indices: vi > 65535 ? new Uint32Array(idx) : new Uint16Array(idx),
      indexCount: idx.length,
      indexType: vi > 65535 ? 0x1405 : 0x1403
    };
  }

  // ── Private offscreen FBO ────────────────────────────
  let offFBO = null, offTex = null, offDepth = null;
  let offW = 0, offH = 0;

  function ensureOffscreen(gl, w, h) {
    if (offW === w && offH === h && offFBO) return;
    if (offFBO) { gl.deleteFramebuffer(offFBO); gl.deleteTexture(offTex); gl.deleteRenderbuffer(offDepth); }

    offTex = gl.createTexture();
    gl.bindTexture(gl.TEXTURE_2D, offTex);
    gl.texImage2D(gl.TEXTURE_2D, 0, gl.RGBA, w, h, 0, gl.RGBA, gl.UNSIGNED_BYTE, null);
    gl.texParameteri(gl.TEXTURE_2D, gl.TEXTURE_MIN_FILTER, gl.LINEAR);
    gl.texParameteri(gl.TEXTURE_2D, gl.TEXTURE_MAG_FILTER, gl.LINEAR);
    gl.texParameteri(gl.TEXTURE_2D, gl.TEXTURE_WRAP_S, gl.CLAMP_TO_EDGE);
    gl.texParameteri(gl.TEXTURE_2D, gl.TEXTURE_WRAP_T, gl.CLAMP_TO_EDGE);

    offDepth = gl.createRenderbuffer();
    gl.bindRenderbuffer(gl.RENDERBUFFER, offDepth);
    gl.renderbufferStorage(gl.RENDERBUFFER, gl.DEPTH_COMPONENT16, w, h);

    offFBO = gl.createFramebuffer();
    gl.bindFramebuffer(gl.FRAMEBUFFER, offFBO);
    gl.framebufferTexture2D(gl.FRAMEBUFFER, gl.COLOR_ATTACHMENT0, gl.TEXTURE_2D, offTex, 0);
    gl.framebufferRenderbuffer(gl.FRAMEBUFFER, gl.DEPTH_ATTACHMENT, gl.RENDERBUFFER, offDepth);

    offW = w; offH = h;
  }

  // ── Shader compilation helper ────────────────────────
  function makeShader(gl, type, src) {
    const s = gl.createShader(type);
    gl.shaderSource(s, src);
    gl.compileShader(s);
    if (!gl.getShaderParameter(s, gl.COMPILE_STATUS)) {
      console.warn('text3d shader err:', gl.getShaderInfoLog(s));
      gl.deleteShader(s); return null;
    }
    return s;
  }

  // ── 3D program (for offscreen render) ─────────────────
  const VS_3D = `#version 300 es
in vec3 a_position;
uniform mat4 u_mvp;
uniform mat4 u_modelView;
out vec3 v_pos;
void main() {
  vec4 p = u_modelView * vec4(a_position, 1.0);
  v_pos = p.xyz;
  gl_Position = u_mvp * vec4(a_position, 1.0);
}`;

  const FS_3D = `#version 300 es
precision highp float;
in vec3 v_pos;
out vec4 fragColor;
uniform vec3 u_albedo;
void main() {
  vec3 N = normalize(cross(dFdx(v_pos), dFdy(v_pos)));
  if (!gl_FrontFacing) N = -N;
  vec3 L = normalize(vec3(0.4, 0.6, 1.0));
  float diff = max(dot(N, L), 0.0);
  fragColor = vec4(u_albedo * (0.15 + diff * 0.85), 1.0);
}`;

  let prog3D = null, progGL = null;

  function getProg3D(gl) {
    if (prog3D && progGL === gl) return prog3D;
    const vs = makeShader(gl, gl.VERTEX_SHADER, VS_3D);
    const fs = makeShader(gl, gl.FRAGMENT_SHADER, FS_3D);
    if (!vs || !fs) return null;
    const p = gl.createProgram();
    gl.attachShader(p, vs); gl.attachShader(p, fs);
    gl.linkProgram(p);
    if (!gl.getProgramParameter(p, gl.LINK_STATUS)) {
      console.warn('text3d link err:', gl.getProgramInfoLog(p));
      gl.deleteProgram(p); return null;
    }
    prog3D = p; progGL = gl;
    return p;
  }

  // ── Composite program + quad (self-contained) ────────
  const VS_COMP = `#version 300 es
in vec2 a_position; in vec2 a_texCoord;
out vec2 v_texCoord;
void main() { gl_Position=vec4(a_position,0.,1.); v_texCoord=a_texCoord; }`;

  const FS_COMP = `#version 300 es
precision highp float;
in vec2 v_texCoord; out vec4 fragColor;
uniform sampler2D u_tex;
void main() { fragColor=texture(u_tex,v_texCoord); }`;

  let compVAO = null, compProg = null, compGL = null;

  function getCompRes(gl) {
    if (compVAO && compGL === gl) return { vao: compVAO, prog: compProg };

    // Fullscreen quad: pos(2) + texCoord(2)
    const data = new Float32Array([
      -1,-1, 0,0,   1,-1, 1,0,  -1,1, 0,1,
      -1,1,  0,1,   1,-1, 1,0,   1,1, 1,1,
    ]);
    compVAO = gl.createVertexArray();
    gl.bindVertexArray(compVAO);
    const vbo = gl.createBuffer();
    gl.bindBuffer(gl.ARRAY_BUFFER, vbo);
    gl.bufferData(gl.ARRAY_BUFFER, data, gl.STATIC_DRAW);
    gl.enableVertexAttribArray(0);
    gl.vertexAttribPointer(0, 2, gl.FLOAT, false, 16, 0);
    gl.enableVertexAttribArray(1);
    gl.vertexAttribPointer(1, 2, gl.FLOAT, false, 16, 8);
    gl.bindVertexArray(null);

    const vs = makeShader(gl, gl.VERTEX_SHADER, VS_COMP);
    const fs = makeShader(gl, gl.FRAGMENT_SHADER, FS_COMP);
    compProg = gl.createProgram();
    gl.attachShader(compProg, vs); gl.attachShader(compProg, fs);
    gl.linkProgram(compProg);
    compGL = gl;
    return { vao: compVAO, prog: compProg };
  }

  // ── Matrix helpers ─────────────────────────────────
  function perspective(out, fovY, aspect, near, far) {
    const f = 1 / Math.tan(fovY / 2);
    out.fill(0);
    out[0] = f / aspect; out[5] = f;
    out[10] = (far + near) / (near - far); out[11] = -1;
    out[14] = (2 * far * near) / (near - far);
  }
  function rotateY(out, angle) {
    const c = Math.cos(angle), s = Math.sin(angle);
    out.fill(0);
    out[0] = c; out[2] = s; out[5] = 1; out[8] = -s; out[10] = c; out[15] = 1;
  }
  function translate(out, x, y, z) {
    out.fill(0);
    out[0] = out[5] = out[10] = out[15] = 1;
    out[12] = x; out[13] = y; out[14] = z;
  }
  function scaleM(out, s) {
    out.fill(0);
    out[0] = out[5] = out[10] = s;
    out[15] = 1;
  }
  // a, b, out all column-major; out = a * b
  function mul4(out, a, b) {
    for (let i = 0; i < 4; i++)
      for (let j = 0; j < 4; j++)
        out[j*4+i] = a[i]*b[j*4] + a[4+i]*b[j*4+1] + a[8+i]*b[j*4+2] + a[12+i]*b[j*4+3];
  }

  // ── Geometry cache ─────────────────────────────────
  let cacheKey = '', cacheGeo = null;

  function getGeo(text, depth) {
    const key = text + '|' + depth;
    if (key !== cacheKey || !cacheGeo) {
      cacheKey = key;
      cacheGeo = buildMesh(text || 'A', 'Arial, sans-serif', depth, 64);
    }
    return cacheGeo;
  }

  // ── Register ───────────────────────────────────────
  EffectRegistry.register({
    type: 'Text3D', category: 'canvas', icon: '🔤', color: '#ffab00',
    inputs: ['输入'], outputs: ['输出'],
    params: [
      { name: 'text', label: '文字', type: 'text', default: 'Hello' },
      { name: 'depth', label: '立体深度', min: 0.05, max: 2, step: 0.01, default: 0.6, unit: '' },
      { name: 'scale', label: '缩放', min: 0.1, max: 100, step: 0.01, default: 1.0, unit: '' },
      { name: 'rotY', label: 'Y轴旋转', min: -90, max: 90, step: 0.5, default: -20, unit: '°' },
      { name: 'r', label: '颜色R', min: 0, max: 1, step: 0.01, default: 0.9, unit: '' },
      { name: 'g', label: '颜色G', min: 0, max: 1, step: 0.01, default: 0.6, unit: '' },
      { name: 'b', label: '颜色B', min: 0, max: 1, step: 0.01, default: 0.1, unit: '' },
    ],
    shaderName: 'text3d',
    shader: `void main(){ fragColor=texture(u_tex,v_texCoord); }`,

    render(ctx) {
      const { gl, inputTex, width, height, fb, fbTextures, blitInput, params } = ctx;
      const dstIdx = (inputTex === fbTextures[0]) ? 1 : 0;

      // ── Build / update geometry ──
      const txt = params.text || 'Hello';
      const geo = getGeo(txt, params.depth);
      if (!geo.vao) {
        geo.vao = gl.createVertexArray();
        gl.bindVertexArray(geo.vao);
        const vbo = gl.createBuffer();
        gl.bindBuffer(gl.ARRAY_BUFFER, vbo);
        gl.bufferData(gl.ARRAY_BUFFER, geo.vertices, gl.STATIC_DRAW);
        gl.enableVertexAttribArray(0);
        gl.vertexAttribPointer(0, 3, gl.FLOAT, false, 0, 0);
        geo.ibo = gl.createBuffer();
        gl.bindBuffer(gl.ELEMENT_ARRAY_BUFFER, geo.ibo);
        gl.bufferData(gl.ELEMENT_ARRAY_BUFFER, geo.indices, gl.STATIC_DRAW);
        gl.bindVertexArray(null);
      }
      if (geo.indexCount === 0) { blitInput(fb[dstIdx]); return dstIdx; }

      // ── Step 1: render 3D text to offscreen FBO ──
      ensureOffscreen(gl, width, height);
      const p3d = getProg3D(gl);
      if (!p3d) { blitInput(fb[dstIdx]); return dstIdx; }

      gl.bindFramebuffer(gl.FRAMEBUFFER, offFBO);
      gl.viewport(0, 0, width, height);
      gl.clearColor(0, 0, 0, 0);
      gl.clear(gl.COLOR_BUFFER_BIT | gl.DEPTH_BUFFER_BIT);

      gl.enable(gl.DEPTH_TEST);
      gl.depthFunc(gl.LEQUAL);
      gl.enable(gl.CULL_FACE);

      gl.useProgram(p3d);

      const proj = new Float32Array(16), model = new Float32Array(16);
      const viewT = new Float32Array(16), modelView = new Float32Array(16);
      const mvp = new Float32Array(16);
      const scaleMat = new Float32Array(16), rotScale = new Float32Array(16);

      perspective(proj, 45 * Math.PI / 180, width / height, 0.1, 50);
      translate(viewT, 0, 0, -10);
      scaleM(scaleMat, params.scale || 0.5);
      rotateY(model, params.rotY * Math.PI / 180);
      mul4(rotScale, model, scaleMat);          // rotScale = rotateY * scale
      mul4(modelView, viewT, rotScale);          // modelView = viewT * rotScale
      mul4(mvp, proj, modelView);                // mvp = proj * modelView

      gl.uniformMatrix4fv(gl.getUniformLocation(p3d, 'u_mvp'), false, mvp);
      gl.uniformMatrix4fv(gl.getUniformLocation(p3d, 'u_modelView'), false, modelView);
      gl.uniform3f(gl.getUniformLocation(p3d, 'u_albedo'), params.r, params.g, params.b);

      gl.bindVertexArray(geo.vao);
      gl.drawElements(gl.TRIANGLES, geo.indexCount, geo.indexType || gl.UNSIGNED_SHORT, 0);
      gl.bindVertexArray(null);

      gl.disable(gl.DEPTH_TEST);
      gl.disable(gl.CULL_FACE);

      // ── Step 2: composite onto output FBO ──
      blitInput(fb[dstIdx]);
      const comp = getCompRes(gl);
      gl.bindFramebuffer(gl.FRAMEBUFFER, fb[dstIdx]);
      gl.viewport(0, 0, width, height);
      gl.enable(gl.BLEND);
      gl.blendFunc(gl.SRC_ALPHA, gl.ONE_MINUS_SRC_ALPHA);
      gl.useProgram(comp.prog);
      gl.activeTexture(gl.TEXTURE0);
      gl.bindTexture(gl.TEXTURE_2D, offTex);
      gl.uniform1i(gl.getUniformLocation(comp.prog, 'u_tex'), 0);
      gl.bindVertexArray(comp.vao);
      gl.drawArrays(gl.TRIANGLES, 0, 6);
      gl.disable(gl.BLEND);
      gl.bindVertexArray(null);

      return dstIdx;
    }
  });
})();

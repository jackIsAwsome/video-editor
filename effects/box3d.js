// ── Box3D effect: 6-face textured cube with 3D rotation ──
(function() {
  const HALF = 0.5;

  // ── Cube mesh (pre-built, non-indexed) ─────────────
  function buildCube() {
    const h = HALF;
    const verts = [];
    function face(v0, v1, v2, v3) {
      verts.push(...v0, ...v1, ...v2, ...v0, ...v2, ...v3);
    }
    // Each vertex: px,py,pz, u,v   (interleaved, stride=20)
    // Front  (z+)    Back   (z-)    Right  (x+)
    face([-h,-h, h, 0,0],[ h,-h, h, 1,0],[ h, h, h, 1,1],[-h, h, h, 0,1]);
    face([ h,-h,-h, 0,0],[-h,-h,-h, 1,0],[-h, h,-h, 1,1],[ h, h,-h, 0,1]);
    face([ h,-h, h, 0,0],[ h,-h,-h, 1,0],[ h, h,-h, 1,1],[ h, h, h, 0,1]);
    // Left   (x-)    Top    (y+)    Bottom (y-)
    face([-h,-h,-h, 0,0],[-h,-h, h, 1,0],[-h, h, h, 1,1],[-h, h,-h, 0,1]);
    face([-h, h, h, 0,0],[ h, h, h, 1,0],[ h, h,-h, 1,1],[-h, h,-h, 0,1]);
    face([-h,-h,-h, 0,0],[ h,-h,-h, 1,0],[ h,-h, h, 1,1],[-h,-h, h, 0,1]);
    return { vertices: new Float32Array(verts), vertexCount: 36 };
  }

  // ── Offscreen FBO ──────────────────────────────────
  let offFBO = null, offTex = null, offDepth = null, offW = 0, offH = 0;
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

  // ── Shader helpers ─────────────────────────────────
  function makeShader(gl, type, src) {
    const s = gl.createShader(type);
    gl.shaderSource(s, src);
    gl.compileShader(s);
    if (!gl.getShaderParameter(s, gl.COMPILE_STATUS)) {
      console.warn('box3d shader err:', gl.getShaderInfoLog(s));
      gl.deleteShader(s); return null;
    }
    return s;
  }

  // ── 3D textured program ────────────────────────────
  const VS_3D = `#version 300 es
in vec3 a_position;
in vec2 a_texCoord;
uniform mat4 u_mvp;
uniform mat4 u_modelView;
out vec3 v_pos;
out vec2 v_texCoord;
void main() {
  vec4 p = u_modelView * vec4(a_position, 1.0);
  v_pos = p.xyz;
  v_texCoord = a_texCoord;
  gl_Position = u_mvp * vec4(a_position, 1.0);
}`;

  const FS_3D = `#version 300 es
precision highp float;
in vec3 v_pos;
in vec2 v_texCoord;
out vec4 fragColor;
uniform sampler2D u_tex;
void main() {
  vec3 N = normalize(cross(dFdx(v_pos), dFdy(v_pos)));
  if (!gl_FrontFacing) N = -N;
  vec3 L = normalize(vec3(0.4, 0.6, 1.0));
  float diff = max(dot(N, L), 0.0);
  vec4 col = texture(u_tex, v_texCoord);
  fragColor = vec4(col.rgb * (0.2 + diff * 0.8), 1.0);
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
      console.warn('box3d link err:', gl.getProgramInfoLog(p));
      gl.deleteProgram(p); return null;
    }
    prog3D = p; progGL = gl;
    return p;
  }

  // ── Composite program + fullscreen quad ────────────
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

  // ── Matrix helpers (column-major) ──────────────────
  function perspective(out, fovY, aspect, near, far) {
    const f = 1 / Math.tan(fovY / 2);
    out.fill(0);
    out[0] = f / aspect; out[5] = f;
    out[10] = (far + near) / (near - far); out[11] = -1;
    out[14] = (2 * far * near) / (near - far);
  }
  function rotateX(out, angle) {
    const c = Math.cos(angle), s = Math.sin(angle);
    out.fill(0);
    out[0] = 1; out[5] = c; out[6] = s;
    out[9] = -s; out[10] = c; out[15] = 1;
  }
  function rotateY(out, angle) {
    const c = Math.cos(angle), s = Math.sin(angle);
    out.fill(0);
    out[0] = c; out[2] = s; out[5] = 1; out[8] = -s; out[10] = c; out[15] = 1;
  }
  function rotateZ(out, angle) {
    const c = Math.cos(angle), s = Math.sin(angle);
    out.fill(0);
    out[0] = c; out[1] = s; out[4] = -s; out[5] = c; out[10] = 1; out[15] = 1;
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
  function mul4(out, a, b) {
    for (let i = 0; i < 4; i++)
      for (let j = 0; j < 4; j++)
        out[j*4+i] = a[i]*b[j*4] + a[4+i]*b[j*4+1] + a[8+i]*b[j*4+2] + a[12+i]*b[j*4+3];
  }

  // ── Geometry cache ─────────────────────────────────
  let cubeGeo = null;
  function getGeo(gl) {
    if (cubeGeo) return cubeGeo;
    const geo = buildCube();
    geo.vao = gl.createVertexArray();
    gl.bindVertexArray(geo.vao);
    const vbo = gl.createBuffer();
    gl.bindBuffer(gl.ARRAY_BUFFER, vbo);
    gl.bufferData(gl.ARRAY_BUFFER, geo.vertices, gl.STATIC_DRAW);
    // location 0: position (vec3)
    gl.enableVertexAttribArray(0);
    gl.vertexAttribPointer(0, 3, gl.FLOAT, false, 20, 0);
    // location 1: texCoord (vec2)
    gl.enableVertexAttribArray(1);
    gl.vertexAttribPointer(1, 2, gl.FLOAT, false, 20, 12);
    gl.bindVertexArray(null);
    cubeGeo = geo;
    return geo;
  }

  // ── Register ───────────────────────────────────────
  EffectRegistry.register({
    type: 'Box3D', category: 'canvas', icon: '📦', color: '#00bcd4',
    inputs: ['输入'], outputs: ['输出'],
    params: [
      { name: 'scale',  label: '缩放',    min: 0.1, max: 3,   step: 0.01, default: 1.0, unit: '' },
      { name: 'rotX',   label: 'X轴旋转', min: -180, max: 180, step: 0.5, default: -20, unit: '°' },
      { name: 'rotY',   label: 'Y轴旋转', min: -180, max: 180, step: 0.5, default: 30,  unit: '°' },
      { name: 'rotZ',   label: 'Z轴旋转', min: -180, max: 180, step: 0.5, default: 0,   unit: '°' },
      { name: 'spin',   label: '自动旋转', min: -180, max: 180, step: 1,   default: 0,   unit: '°/s' },
    ],
    shaderName: 'box3d',
    shader: `void main(){ fragColor=texture(u_tex,v_texCoord); }`,

    render(ctx) {
      const { gl, inputTex, width, height, fb, fbTextures, blitInput, params, time } = ctx;
      const dstIdx = (inputTex === fbTextures[0]) ? 1 : 0;

      // Build cube mesh once
      const geo = getGeo(gl);

      // ── Step 1: render 3D cube to offscreen FBO ──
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

      // Matrix chain: mvp = P * T * Rz * Ry * Rx * S
      const proj    = new Float32Array(16);
      const viewT   = new Float32Array(16);
      const sMat    = new Float32Array(16);
      const rxMat   = new Float32Array(16);
      const ryMat   = new Float32Array(16);
      const rzMat   = new Float32Array(16);
      const tmp1    = new Float32Array(16);
      const tmp2    = new Float32Array(16);
      const tmp3    = new Float32Array(16);
      const model   = new Float32Array(16);
      const modelView = new Float32Array(16);
      const mvp     = new Float32Array(16);

      perspective(proj, 45 * Math.PI / 180, width / height, 0.1, 30);
      translate(viewT, 0, 0, -5);

      const s = params.scale != null ? params.scale : 1.0;
      const rx = (params.rotX || 0) * Math.PI / 180;
      const baseRy = (params.rotY || 0) * Math.PI / 180;
      const spin = params.spin || 0;
      const ry = baseRy + time * spin * Math.PI / 180;
      const rz = (params.rotZ || 0) * Math.PI / 180;

      scaleM(sMat, s);
      rotateX(rxMat, rx);
      rotateY(ryMat, ry);
      rotateZ(rzMat, rz);

      mul4(tmp1, rxMat, sMat);     // Rx * S
      mul4(tmp2, ryMat, tmp1);     // Ry * Rx * S
      mul4(model, rzMat, tmp2);    // Rz * Ry * Rx * S
      mul4(modelView, viewT, model);
      mul4(mvp, proj, modelView);

      gl.uniformMatrix4fv(gl.getUniformLocation(p3d, 'u_mvp'), false, mvp);
      gl.uniformMatrix4fv(gl.getUniformLocation(p3d, 'u_modelView'), false, modelView);

      // Bind input texture (video frame) for face sampling
      gl.activeTexture(gl.TEXTURE0);
      gl.bindTexture(gl.TEXTURE_2D, inputTex);
      gl.uniform1i(gl.getUniformLocation(p3d, 'u_tex'), 0);

      gl.bindVertexArray(geo.vao);
      gl.drawArrays(gl.TRIANGLES, 0, geo.vertexCount);
      gl.bindVertexArray(null);

      gl.disable(gl.DEPTH_TEST);
      gl.disable(gl.CULL_FACE);

      // ── Step 2: composite cube onto transparent output ──
      gl.bindFramebuffer(gl.FRAMEBUFFER, fb[dstIdx]);
      gl.clearColor(0, 0, 0, 0);
      gl.clear(gl.COLOR_BUFFER_BIT);
      const comp = getCompRes(gl);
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

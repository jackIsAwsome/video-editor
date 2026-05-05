// ── WebGL Engine ─────────────────────────────────────
// GPU-accelerated video effects pipeline

let gl = null, glReady = false;
let quadVAO, videoTexture;
let fbTextures = [], fb = [], fbWidth = 0, fbHeight = 0;
let currentProgram = null;
const programCache = {};

const VS = `#version 300 es
in vec2 a_position; in vec2 a_texCoord;
out vec2 v_texCoord;
void main() { gl_Position=vec4(a_position,0.,1.); v_texCoord=a_texCoord; }`;

let lastShaderError = '';
const geometryCache = {}; // shaderName → { vao, vertexCount, drawMode }

function compileShader(type, src) {
  const s = gl.createShader(type);
  gl.shaderSource(s, src);
  gl.compileShader(s);
  if (!gl.getShaderParameter(s, gl.COMPILE_STATUS)) {
    lastShaderError = gl.getShaderInfoLog(s);
    console.warn('Shader compile:', lastShaderError);
  }
  return s;
}

function getProgram(name, fsSrc) {
  if (programCache[name]) return programCache[name];
  if (fsSrc) {
    lastShaderError = '';
    const vsSrc = EffectRegistry.getVS(name) || VS;
    const vs = compileShader(gl.VERTEX_SHADER, vsSrc);
    const fs = compileShader(gl.FRAGMENT_SHADER, fsSrc);
    if (lastShaderError) { gl.deleteShader(vs); gl.deleteShader(fs); return null; }
    const p = gl.createProgram();
    gl.attachShader(p, vs); gl.attachShader(p, fs);
    gl.linkProgram(p);
    if (!gl.getProgramParameter(p, gl.LINK_STATUS)) {
      lastShaderError = gl.getProgramInfoLog(p);
      console.warn('Link error ('+name+'):', lastShaderError);
      gl.deleteProgram(p);
      gl.deleteShader(vs); gl.deleteShader(fs);
      return null;
    }
    gl.deleteShader(vs); gl.deleteShader(fs);
    programCache[name] = p;
  }
  return programCache[name];
}

const DRAW_MODES = { TRIANGLES: 4, POINTS: 0, LINES: 1, LINE_STRIP: 3, TRIANGLE_STRIP: 5, TRIANGLE_FAN: 6 };

function ensureGeometry(shaderName) {
  if (geometryCache[shaderName]) return geometryCache[shaderName];
  const geo = EffectRegistry.getGeometry(shaderName);
  if (!geo) {
    geometryCache[shaderName] = { vao: quadVAO, vertexCount: 6, drawMode: gl.TRIANGLES };
    return geometryCache[shaderName];
  }
  const vao = gl.createVertexArray();
  gl.bindVertexArray(vao);
  const vbo = gl.createBuffer();
  gl.bindBuffer(gl.ARRAY_BUFFER, vbo);
  gl.bufferData(gl.ARRAY_BUFFER, geo.vertices, gl.STATIC_DRAW);
  geo.attributes.forEach(attr => {
    gl.enableVertexAttribArray(attr.location);
    gl.vertexAttribPointer(attr.location, attr.size, gl.FLOAT, false, geo.stride, attr.offset);
  });
  gl.bindVertexArray(null);
  const drawMode = DRAW_MODES[geo.drawMode] || gl.TRIANGLES;
  geometryCache[shaderName] = { vao, vertexCount: geo.vertexCount, drawMode };
  return geometryCache[shaderName];
}

function initWebGL(canvas) {
  gl = canvas.getContext('webgl2', { preserveDrawingBuffer: true });
  if (!gl) { console.warn('WebGL2 not available'); return false; }

  // Fullscreen quad: position(2) + texCoord(2), standard mapping (bottom-left origin)
  const vertices = new Float32Array([
    -1, -1,  0, 0,
     1, -1,  1, 0,
    -1,  1,  0, 1,
    -1,  1,  0, 1,
     1, -1,  1, 0,
     1,  1,  1, 1,
  ]);
  const vbo = gl.createBuffer();
  gl.bindBuffer(gl.ARRAY_BUFFER, vbo);
  gl.bufferData(gl.ARRAY_BUFFER, vertices, gl.STATIC_DRAW);

  quadVAO = gl.createVertexArray();
  gl.bindVertexArray(quadVAO);
  gl.enableVertexAttribArray(0);
  gl.vertexAttribPointer(0, 2, gl.FLOAT, false, 16, 0);
  gl.enableVertexAttribArray(1);
  gl.vertexAttribPointer(1, 2, gl.FLOAT, false, 16, 8);
  gl.bindVertexArray(null);

  // Video texture
  videoTexture = gl.createTexture();
  gl.bindTexture(gl.TEXTURE_2D, videoTexture);
  gl.texParameteri(gl.TEXTURE_2D, gl.TEXTURE_MIN_FILTER, gl.LINEAR);
  gl.texParameteri(gl.TEXTURE_2D, gl.TEXTURE_MAG_FILTER, gl.LINEAR);
  gl.texParameteri(gl.TEXTURE_2D, gl.TEXTURE_WRAP_S, gl.CLAMP_TO_EDGE);
  gl.texParameteri(gl.TEXTURE_2D, gl.TEXTURE_WRAP_T, gl.CLAMP_TO_EDGE);

  // Passthrough shader (always needed)
  getProgram('passthrough', EffectRegistry.shaders().passthrough ||
    `#version 300 es
precision highp float;
in vec2 v_texCoord; out vec4 fragColor;
uniform sampler2D u_tex; uniform vec2 u_res;
void main(){fragColor=texture(u_tex,v_texCoord);}`);

  glReady = true;
  return true;
}

// Exposed for dynamically registered effects
function compileEffectShader(name, force) {
  const src = EffectRegistry.shaders()[name];
  if (!src) return { ok: false, error: '着色器源码未找到: ' + name };
  if (force && programCache[name]) {
    gl.deleteProgram(programCache[name]);
    delete programCache[name];
    if (geometryCache[name]) { delete geometryCache[name]; }
  }
  lastShaderError = '';
  const prog = getProgram(name, src);
  if (lastShaderError) return { ok: false, error: lastShaderError };
  if (!prog) return { ok: false, error: '程序链接失败' };
  const ok = gl.getProgramParameter(prog, gl.LINK_STATUS);
  return ok ? { ok: true } : { ok: false, error: '程序无效: ' + name };
}

function precompileAllShaders() {
  const shaders = EffectRegistry.shaders();
  Object.entries(shaders).forEach(([name, src]) => getProgram(name, src));
}

function ensureFBOs(w, h) {
  if (fbWidth === w && fbHeight === h) return;
  fbTextures.forEach(t => t && gl.deleteTexture(t));
  fb.forEach(f => f && gl.deleteFramebuffer(f));
  fbTextures = []; fb = [];

  const depthRB = gl.createRenderbuffer();
  gl.bindRenderbuffer(gl.RENDERBUFFER, depthRB);
  gl.renderbufferStorage(gl.RENDERBUFFER, gl.DEPTH_COMPONENT16, w, h);

  for (let i = 0; i < 2; i++) {
    const tex = gl.createTexture();
    gl.bindTexture(gl.TEXTURE_2D, tex);
    gl.texImage2D(gl.TEXTURE_2D, 0, gl.RGBA, w, h, 0, gl.RGBA, gl.UNSIGNED_BYTE, null);
    gl.texParameteri(gl.TEXTURE_2D, gl.TEXTURE_MIN_FILTER, gl.LINEAR);
    gl.texParameteri(gl.TEXTURE_2D, gl.TEXTURE_MAG_FILTER, gl.LINEAR);
    gl.texParameteri(gl.TEXTURE_2D, gl.TEXTURE_WRAP_S, gl.CLAMP_TO_EDGE);
    gl.texParameteri(gl.TEXTURE_2D, gl.TEXTURE_WRAP_T, gl.CLAMP_TO_EDGE);
    const fbo = gl.createFramebuffer();
    gl.bindFramebuffer(gl.FRAMEBUFFER, fbo);
    gl.framebufferTexture2D(gl.FRAMEBUFFER, gl.COLOR_ATTACHMENT0, gl.TEXTURE_2D, tex, 0);
    gl.framebufferRenderbuffer(gl.FRAMEBUFFER, gl.DEPTH_ATTACHMENT, gl.RENDERBUFFER, depthRB);
    fbTextures.push(tex); fb.push(fbo);
  }
  fbWidth = w; fbHeight = h;
}

function renderGLEffect(shaderName, params, inputTex, dstFbo, w, h, time) {
  const prog = getProgram(shaderName);
  gl.useProgram(prog);
  gl.bindFramebuffer(gl.FRAMEBUFFER, dstFbo);
  gl.viewport(0, 0, w, h);

  gl.activeTexture(gl.TEXTURE0);
  gl.bindTexture(gl.TEXTURE_2D, inputTex);
  gl.uniform1i(gl.getUniformLocation(prog, 'u_tex'), 0);
  const resLoc = gl.getUniformLocation(prog, 'u_res');
  if (resLoc) gl.uniform2f(resLoc, w, h);
  const timeLoc = gl.getUniformLocation(prog, 'u_time');
  if (timeLoc) gl.uniform1f(timeLoc, time);

  Object.entries(params).forEach(([key, val]) => {
    const loc = gl.getUniformLocation(prog, 'u_' + key);
    if (loc) gl.uniform1f(loc, val);
  });

  const geo = ensureGeometry(shaderName);
  gl.bindVertexArray(geo.vao);
  gl.drawArrays(geo.drawMode, 0, geo.vertexCount);
}

function processFrameGL(video, canvas, getChainFn) {
  const vw = video.videoWidth || 0;
  const vh = video.videoHeight || 0;

  if (vw > 0 && vh > 0) {
    if (canvas.width !== vw || canvas.height !== vh) {
      canvas.width = vw; canvas.height = vh;
    }
    ensureFBOs(vw, vh);

    // Upload video frame (flip Y: video is top-down, WebGL is bottom-up)
    gl.bindTexture(gl.TEXTURE_2D, videoTexture);
    gl.pixelStorei(gl.UNPACK_FLIP_Y_WEBGL, true);
    gl.texImage2D(gl.TEXTURE_2D, 0, gl.RGBA, gl.RGBA, gl.UNSIGNED_BYTE, video);
    gl.pixelStorei(gl.UNPACK_FLIP_Y_WEBGL, false);

    const chain = getChainFn();
    const shaderMap = EffectRegistry.shaderMap();
    let srcTex = videoTexture;
    let dstIdx = 0;
    // Use video.currentTime so shader animations pause/resume with video playback
    const time = video.currentTime || 0;

    chain.forEach(node => {
      const sn = shaderMap[node.type];
      if (!sn) return;
      const def = EffectRegistry.nodeDefs()[node.type];
      const uniforms = {};
      (def.params || []).forEach(p => { uniforms[p.name] = node.params[p.name]; });

      const renderFn = EffectRegistry.getRender(node.type);
      if (renderFn) {
        // Effect has its own render logic — delegate everything
        const ctx = {
          gl, inputTex: srcTex, width: vw, height: vh, time,
          params: uniforms, shaderName: sn,
          fb, fbTextures,
          renderPass: (u, inTex, dstFbo) => renderGLEffect(sn, u, inTex, dstFbo, vw, vh, time),
          blitInput: (dstFbo) => renderGLEffect('passthrough', {}, srcTex, dstFbo, vw, vh, time)
        };
        dstIdx = renderFn(ctx) % 2;
        srcTex = fbTextures[dstIdx];
        dstIdx = 1 - dstIdx;
      } else {
        // Generic path: single-pass shader (default for simple effects)
        renderGLEffect(sn, uniforms, srcTex, fb[dstIdx], vw, vh, time);
        srcTex = fbTextures[dstIdx];
        dstIdx = 1 - dstIdx;
      }
    });

    // Blit final to canvas
    gl.bindFramebuffer(gl.FRAMEBUFFER, null);
    gl.viewport(0, 0, canvas.width, canvas.height);
    const finalProg = getProgram('passthrough');
    gl.useProgram(finalProg);
    gl.activeTexture(gl.TEXTURE0);
    gl.bindTexture(gl.TEXTURE_2D, srcTex);
    gl.uniform1i(gl.getUniformLocation(finalProg, 'u_tex'), 0);
    gl.bindVertexArray(quadVAO);
    gl.drawArrays(gl.TRIANGLES, 0, 6);
  }
}

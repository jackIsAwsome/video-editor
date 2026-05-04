// ── Text2D effect: 2D text overlay with font/size/color controls ──
(function() {
  let offCanvas = null;
  let textTex = null, texGL = null;

  function ensureCanvas(w, h) {
    if (!offCanvas) offCanvas = document.createElement('canvas');
    if (offCanvas.width !== w || offCanvas.height !== h) {
      offCanvas.width = w; offCanvas.height = h;
    }
    return offCanvas;
  }

  function ensureTexture(gl, w, h) {
    if (!textTex || texGL !== gl) {
      if (textTex && texGL === gl) gl.deleteTexture(textTex);
      textTex = gl.createTexture();
      texGL = gl;
      gl.bindTexture(gl.TEXTURE_2D, textTex);
      gl.texImage2D(gl.TEXTURE_2D, 0, gl.RGBA, w, h, 0, gl.RGBA, gl.UNSIGNED_BYTE, null);
      gl.texParameteri(gl.TEXTURE_2D, gl.TEXTURE_MIN_FILTER, gl.LINEAR);
      gl.texParameteri(gl.TEXTURE_2D, gl.TEXTURE_MAG_FILTER, gl.LINEAR);
      gl.texParameteri(gl.TEXTURE_2D, gl.TEXTURE_WRAP_S, gl.CLAMP_TO_EDGE);
      gl.texParameteri(gl.TEXTURE_2D, gl.TEXTURE_WRAP_T, gl.CLAMP_TO_EDGE);
    }
    return textTex;
  }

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
    const vs = gl.createShader(gl.VERTEX_SHADER);
    gl.shaderSource(vs, VS_COMP); gl.compileShader(vs);
    const fs = gl.createShader(gl.FRAGMENT_SHADER);
    gl.shaderSource(fs, FS_COMP); gl.compileShader(fs);
    compProg = gl.createProgram();
    gl.attachShader(compProg, vs); gl.attachShader(compProg, fs);
    gl.linkProgram(compProg);
    compGL = gl;
    return { vao: compVAO, prog: compProg };
  }

  EffectRegistry.register({
    type: 'Text2D', category: 'canvas', icon: '📝', color: '#4fc3f7',
    inputs: ['输入'], outputs: ['输出'],
    params: [
      { name: 'text', label: '文字', type: 'text', default: 'Hello' },
      { name: 'font', label: '字体', type: 'text', default: 'Arial' },
      { name: 'fontSize', label: '字体大小', min: 16, max: 200, step: 1, default: 64, unit: 'px' },
      { name: 'offsetX', label: 'X偏移', min: -1, max: 1, step: 0.01, default: 0, unit: '' },
      { name: 'offsetY', label: 'Y偏移', min: -1, max: 1, step: 0.01, default: 0, unit: '' },
      { name: 'r', label: '颜色R', min: 0, max: 1, step: 0.01, default: 1, unit: '' },
      { name: 'g', label: '颜色G', min: 0, max: 1, step: 0.01, default: 1, unit: '' },
      { name: 'b', label: '颜色B', min: 0, max: 1, step: 0.01, default: 1, unit: '' },
    ],
    shaderName: 'text2d',
    shader: `void main(){ fragColor=texture(u_tex,v_texCoord); }`,

    render(ctx) {
      const { gl, inputTex, width, height, fb, fbTextures, blitInput, params } = ctx;
      const dstIdx = (inputTex === fbTextures[0]) ? 1 : 0;
      blitInput(fb[dstIdx]);

      const txt = params.text || '';
      if (!txt) return dstIdx;

      const font = params.font || 'Arial';
      const fontSize = params.fontSize || 64;
      const r = params.r ?? 1, g = params.g ?? 1, b = params.b ?? 1;
      const ox = (params.offsetX || 0) * width / 2;
      const oy = (params.offsetY || 0) * height / 2;

      const canvas = ensureCanvas(width, height);
      const c2d = canvas.getContext('2d');
      c2d.clearRect(0, 0, width, height);
      c2d.fillStyle = `rgb(${Math.round(r*255)},${Math.round(g*255)},${Math.round(b*255)})`;
      c2d.font = `bold ${fontSize}px "${font}", sans-serif`;
      c2d.textAlign = 'center';
      c2d.textBaseline = 'middle';
      c2d.fillText(txt, width/2 + ox, height/2 + oy);

      const tex = ensureTexture(gl, width, height);
      gl.bindTexture(gl.TEXTURE_2D, tex);
      gl.pixelStorei(gl.UNPACK_FLIP_Y_WEBGL, true);
      gl.texImage2D(gl.TEXTURE_2D, 0, gl.RGBA, width, height, 0, gl.RGBA, gl.UNSIGNED_BYTE, canvas);
      gl.pixelStorei(gl.UNPACK_FLIP_Y_WEBGL, false);

      const comp = getCompRes(gl);
      gl.bindFramebuffer(gl.FRAMEBUFFER, fb[dstIdx]);
      gl.viewport(0, 0, width, height);
      gl.enable(gl.BLEND);
      gl.blendFunc(gl.SRC_ALPHA, gl.ONE_MINUS_SRC_ALPHA);
      gl.useProgram(comp.prog);
      gl.activeTexture(gl.TEXTURE0);
      gl.bindTexture(gl.TEXTURE_2D, tex);
      gl.uniform1i(gl.getUniformLocation(comp.prog, 'u_tex'), 0);
      gl.bindVertexArray(comp.vao);
      gl.drawArrays(gl.TRIANGLES, 0, 6);
      gl.disable(gl.BLEND);
      gl.bindVertexArray(null);

      return dstIdx;
    }
  });
})();

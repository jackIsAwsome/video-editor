// ── Text3D effect: Three.js TextGeometry (real vector glyphs) ──
(function() {
  let THREE = null, TextGeometry = null;
  let renderer = null, renderCanvas = null;
  let fontData = null, fontPromise = null;
  let scene = null, camera = null, mesh = null;
  let keyLight = null, fillLight = null, rimLight = null;
  let lastKey = '';
  let tex = null, texGL = null;
  let compVAO = null, compProg = null, compGL = null;

  const FONT_URL = 'https://cdn.jsdelivr.net/npm/three@0.157.0/examples/fonts/helvetiker_regular.typeface.json';

  // ── Preload Three.js + font immediately ──
  fontPromise = (async () => {
    try {
      THREE = (await import('three')).default || await import('three');
      const tgMod = await import('three/addons/geometries/TextGeometry.js');
      TextGeometry = tgMod.TextGeometry;
      const { FontLoader } = await import('three/addons/loaders/FontLoader.js');
      const loader = new FontLoader();
      fontData = await new Promise((resolve, reject) => {
        loader.load(FONT_URL, resolve, undefined, reject);
      });
      renderCanvas = document.createElement('canvas');
      renderer = new THREE.WebGLRenderer({ canvas: renderCanvas, alpha: true, premultipliedAlpha: true, preserveDrawingBuffer: true, antialias: true });
      renderer.setPixelRatio(1);
      scene = new THREE.Scene();
      camera = new THREE.PerspectiveCamera(45, 1, 0.1, 100);
      camera.position.set(0, 0, 5);
      // Lighting
      scene.add(new THREE.AmbientLight(0x444444, 1.2));
      keyLight = new THREE.DirectionalLight(0xffffff, 1.5);
      keyLight.position.set(0.5, 0.8, 1);
      scene.add(keyLight);
      fillLight = new THREE.DirectionalLight(0x8899cc, 0.6);
      fillLight.position.set(-0.5, -0.2, -0.3);
      scene.add(fillLight);
      rimLight = new THREE.DirectionalLight(0xffffff, 0.5);
      rimLight.position.set(0, -1, 0.1);
      scene.add(rimLight);
    } catch (e) {
      console.warn('Text3D: Three.js or font load failed', e);
    }
  })();

  // ── Composite helpers (WebGL2, same pattern as text2d) ──
  const VS_COMP = `#version 300 es
in vec2 a_position; in vec2 a_texCoord;
out vec2 v_texCoord;
void main() { gl_Position=vec4(a_position,0.,1.); v_texCoord=a_texCoord; }`;

  const FS_COMP = `#version 300 es
precision highp float;
in vec2 v_texCoord; out vec4 fragColor;
uniform sampler2D u_tex;
void main() { fragColor=texture(u_tex,v_texCoord); }`;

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

  function ensureTex(gl, w, h) {
    if (!tex || texGL !== gl) {
      if (tex && texGL === gl) gl.deleteTexture(tex);
      tex = gl.createTexture();
      texGL = gl;
      gl.bindTexture(gl.TEXTURE_2D, tex);
      gl.texImage2D(gl.TEXTURE_2D, 0, gl.RGBA, w, h, 0, gl.RGBA, gl.UNSIGNED_BYTE, null);
      gl.texParameteri(gl.TEXTURE_2D, gl.TEXTURE_MIN_FILTER, gl.LINEAR);
      gl.texParameteri(gl.TEXTURE_2D, gl.TEXTURE_MAG_FILTER, gl.LINEAR);
      gl.texParameteri(gl.TEXTURE_2D, gl.TEXTURE_WRAP_S, gl.CLAMP_TO_EDGE);
      gl.texParameteri(gl.TEXTURE_2D, gl.TEXTURE_WRAP_T, gl.CLAMP_TO_EDGE);
    }
    return tex;
  }

  // ── Update 3D scene ──
  function updateScene(params) {
    const txt = params.text || 'Hello';
    const depth = params.depth || 0.6;
    const size = params.size || 1.5;
    const hex = params.color || '#ff9900';
    const rough = params.roughness != null ? params.roughness : 0.35;
    const metal = params.metalness != null ? params.metalness : 0.1;
    const emHex = params.emissive || '#000000';
    const emInt = params.emissiveIntensity != null ? params.emissiveIntensity : 0;
    const key = txt + '|' + depth + '|' + size + '|' + hex + '|' + rough + '|' + metal + '|' + emHex + '|' + emInt;
    if (key === lastKey && mesh) return;
    lastKey = key;

    if (mesh) {
      mesh.geometry.dispose();
      mesh.material.dispose();
      scene.remove(mesh);
      mesh = null;
    }

    const geom = new TextGeometry(txt, {
      font: fontData,
      size: size,
      height: depth,
      curveSegments: 6,
      bevelEnabled: true,
      bevelThickness: 0.03,
      bevelSize: 0.02,
      bevelOffset: 0,
      bevelSegments: 4,
    });
    geom.computeBoundingBox();
    geom.center();

    const mat = new THREE.MeshStandardMaterial({
      color: new THREE.Color(hex),
      roughness: rough,
      metalness: metal,
      emissive: new THREE.Color(emHex),
      emissiveIntensity: emInt,
    });

    mesh = new THREE.Mesh(geom, mat);
    scene.add(mesh);
  }

  // ── Register ──
  EffectRegistry.register({
    type: 'Text3D', category: 'canvas', icon: '🔤', color: '#ffab00',
    inputs: ['输入'], outputs: ['输出'],
    params: [
      { name: 'text', label: '文字', type: 'text', default: 'Hello' },
      { name: 'size', label: '缩放', min: 0.1, max: 5, step: 0.01, default: 1.5, unit: '' },
      { name: 'depth', label: '立体深度', min: 0.05, max: 2, step: 0.01, default: 0.6, unit: '' },
      { name: 'rotY', label: 'Y轴旋转', min: -90, max: 90, step: 0.5, default: -20, unit: '°' },
      { name: 'rotX', label: 'X轴旋转', min: -90, max: 90, step: 0.5, default: 0, unit: '°' },
      { name: 'rotZ', label: 'Z轴旋转', min: -90, max: 90, step: 0.5, default: 0, unit: '°' },
      { name: 'offsetX', label: 'X偏移', min: -1, max: 1, step: 0.01, default: 0, unit: '' },
      { name: 'offsetY', label: 'Y偏移', min: -1, max: 1, step: 0.01, default: 0, unit: '' },
      { name: 'color', label: '颜色', type: 'color', default: '#ff9900' },
      { name: 'roughness', label: '粗糙度', min: 0, max: 1, step: 0.01, default: 0.35, unit: '' },
      { name: 'metalness', label: '金属度', min: 0, max: 1, step: 0.01, default: 0.1, unit: '' },
      { name: 'emissive', label: '自发光色', type: 'color', default: '#000000' },
      { name: 'emissiveIntensity', label: '自发光强度', min: 0, max: 3, step: 0.05, default: 0, unit: '' },
      { name: 'lightX', label: '主光X', min: -5, max: 5, step: 0.1, default: 0.5, unit: '' },
      { name: 'lightY', label: '主光Y', min: -5, max: 5, step: 0.1, default: 0.8, unit: '' },
      { name: 'lightZ', label: '主光Z', min: -5, max: 5, step: 0.1, default: 1, unit: '' },
      { name: 'lightIntensity', label: '主光强度', min: 0, max: 5, step: 0.1, default: 1.5, unit: '' },
    ],
    shaderName: 'text3d',
    shader: `void main(){ fragColor=texture(u_tex,v_texCoord); }`,

    render(ctx) {
      const { gl, inputTex, width, height, fb, fbTextures, blitInput, params } = ctx;
      const dstIdx = (inputTex === fbTextures[0]) ? 1 : 0;
      blitInput(fb[dstIdx]);

      // Not ready yet — pass through
      if (!renderer || !fontData) return dstIdx;

      try {
        updateScene(params);

        renderer.setSize(width, height, false);
        camera.aspect = width / height;
        camera.updateProjectionMatrix();

        // Camera orbit around origin
        const rotY = (params.rotY || 0) * Math.PI / 180;
        const rotX = (params.rotX || 0) * Math.PI / 180;
        const rotZ = (params.rotZ || 0) * Math.PI / 180;
        const ox = (params.offsetX || 0) * 1.5;
        const oy = (params.offsetY || 0) * 1.5;

        camera.position.set(ox, oy, 5);
        if (mesh) {
          mesh.rotation.set(rotX, rotY, rotZ);
        }

        // Update light positions
        const lx = params.lightX != null ? params.lightX : 0.5;
        const ly = params.lightY != null ? params.lightY : 0.8;
        const lz = params.lightZ != null ? params.lightZ : 1;
        const li = params.lightIntensity != null ? params.lightIntensity : 1.5;
        if (keyLight) {
          keyLight.position.set(lx, ly, lz);
          keyLight.intensity = li;
        }

        renderer.render(scene, camera);

        // Upload Three.js canvas → WebGL2 texture → composite
        const t = ensureTex(gl, width, height);
        gl.bindTexture(gl.TEXTURE_2D, t);
        gl.pixelStorei(gl.UNPACK_FLIP_Y_WEBGL, true);
        gl.texImage2D(gl.TEXTURE_2D, 0, gl.RGBA, gl.RGBA, gl.UNSIGNED_BYTE, renderCanvas);
        gl.pixelStorei(gl.UNPACK_FLIP_Y_WEBGL, false);

        const comp = getCompRes(gl);
        gl.bindFramebuffer(gl.FRAMEBUFFER, fb[dstIdx]);
        gl.viewport(0, 0, width, height);
        gl.enable(gl.BLEND);
        gl.blendFunc(gl.SRC_ALPHA, gl.ONE_MINUS_SRC_ALPHA);
        gl.useProgram(comp.prog);
        gl.activeTexture(gl.TEXTURE0);
        gl.bindTexture(gl.TEXTURE_2D, t);
        gl.uniform1i(gl.getUniformLocation(comp.prog, 'u_tex'), 0);
        gl.bindVertexArray(comp.vao);
        gl.drawArrays(gl.TRIANGLES, 0, 6);
        gl.disable(gl.BLEND);
        gl.bindVertexArray(null);
      } catch (e) {
        // pass through on error
      }

      return dstIdx;
    }
  });
})();

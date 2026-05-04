// ── Text3D effect: Three.js TextGeometry + opentype.js CJK vector paths ──
(function() {
  let THREE = null, TextGeometry = null, ExtrudeGeometry = null, opentype = null;
  let renderer = null, renderCanvas = null;
  let fontData = null, fontPromise = null;
  let cjkFont = null, cjkFontUrl = '';
  let scene = null, camera = null, mesh = null;
  let keyLight = null, fillLight = null, rimLight = null;
  let lastKey = '';
  let tex = null, texGL = null;
  let compVAO = null, compProg = null, compGL = null;
  let cjkLoadPromise = null;

  const FONT_URL = 'https://cdn.jsdelivr.net/npm/three@0.157.0/examples/fonts/helvetiker_regular.typeface.json';
  const CANVAS_RES = 256;

  // ── Preload Three.js + font ──
  fontPromise = (async () => {
    // Phase 1: core Three.js + TextGeometry (required)
    try {
      THREE = (await import('three')).default || await import('three');
      const tgMod = await import('three/addons/geometries/TextGeometry.js');
      TextGeometry = tgMod.TextGeometry;
      ExtrudeGeometry = THREE.ExtrudeGeometry;
      const { FontLoader } = await import('three/addons/loaders/FontLoader.js');
      const loader = new FontLoader();
      fontData = await new Promise((resolve, reject) => {
        loader.load(FONT_URL, resolve, undefined, reject);
      });
    } catch (e) {
      console.warn('Text3D: core init failed', e);
      return;
    }

    // Phase 2: renderer + scene (required, happens before opentype)
    try {
      renderCanvas = document.createElement('canvas');
      renderer = new THREE.WebGLRenderer({ canvas: renderCanvas, alpha: true, premultipliedAlpha: true, preserveDrawingBuffer: true, antialias: true });
      renderer.setPixelRatio(1);
      scene = new THREE.Scene();
      camera = new THREE.PerspectiveCamera(45, 1, 0.1, 100);
      camera.position.set(0, 0, 5);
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
      console.warn('Text3D: renderer init failed', e);
      return;
    }

    // Phase 3: opentype.js (optional, for CJK vector paths)
    try {
      opentype = (await import('opentype.js')).default || await import('opentype.js');
    } catch (e) {
      console.warn('Text3D: opentype.js unavailable, CJK will use voxel fallback');
    }
  })();

  // ── Load CJK font via opentype.js ──
  async function loadCJKFont(url) {
    if (cjkFont && cjkFontUrl === url) return cjkFont;
    if (!opentype || !url) return null;
    try {
      cjkFont = await opentype.load(url);
      cjkFontUrl = url;
      return cjkFont;
    } catch (e) {
      console.warn('Text3D: CJK font load failed:', url, e);
      return null;
    }
  }

  // ── Detect if text needs CJK ──
  function needsCJK(txt) {
    for (let i = 0; i < txt.length; i++) {
      if (txt.charCodeAt(i) > 0x024F) return true;
    }
    return false;
  }

  // ── Convert opentype.js glyph path → Three.js Shape ──
  function glyphToShape(glyph, fontSize) {
    const path = glyph.getPath(0, 0, fontSize);
    const shape = new THREE.Shape();
    let contour = [];
    const contours = [];
    let isHole = false;

    // Collect contours from path commands
    path.commands.forEach(cmd => {
      if (cmd.type === 'M') {
        if (contour.length >= 6) contours.push({ pts: contour, hole: isHole });
        contour = [cmd.x, cmd.y];
        isHole = false;
      } else if (cmd.type === 'L') {
        contour.push(cmd.x, cmd.y);
      } else if (cmd.type === 'C') {
        // Cubic bezier: sample as line segments for simplicity
        const steps = 8;
        for (let i = 1; i <= steps; i++) {
          const t = i / steps;
          const u = 1 - t;
          const px = u*u*u * contour[contour.length-2] + 3*u*u*t * cmd.x1 + 3*u*t*t * cmd.x2 + t*t*t * cmd.x;
          const py = u*u*u * contour[contour.length-1] + 3*u*u*t * cmd.y1 + 3*u*t*t * cmd.y2 + t*t*t * cmd.y;
          contour.push(px, py);
        }
      } else if (cmd.type === 'Q') {
        const steps = 8;
        for (let i = 1; i <= steps; i++) {
          const t = i / steps;
          const u = 1 - t;
          const px = u*u * contour[contour.length-2] + 2*u*t * cmd.x1 + t*t * cmd.x;
          const py = u*u * contour[contour.length-1] + 2*u*t * cmd.y1 + t*t * cmd.y;
          contour.push(px, py);
        }
      } else if (cmd.type === 'Z') {
        if (contour.length >= 6) contours.push({ pts: contour, hole: isHole });
        contour = [];
        isHole = false;
      }
    });
    // Last contour (unclosed)
    if (contour.length >= 6) contours.push({ pts: contour, hole: isHole });

    if (contours.length === 0) return null;

    // Build shape from contours
    contours.sort((a, b) => contourArea(b.pts) - contourArea(a.pts));

    const outer = contours[0];
    shape.moveTo(outer.pts[0], outer.pts[1]);
    for (let i = 2; i < outer.pts.length; i += 2) {
      shape.lineTo(outer.pts[i], outer.pts[i + 1]);
    }
    shape.closePath();

    // Holes
    for (let h = 1; h < contours.length; h++) {
      const hole = contours[h];
      if (contourArea(hole.pts) < 0.0001) continue;
      const holePath = new THREE.Path();
      holePath.moveTo(hole.pts[0], hole.pts[1]);
      for (let i = 2; i < hole.pts.length; i += 2) {
        holePath.lineTo(hole.pts[i], hole.pts[i + 1]);
      }
      holePath.closePath();
      shape.holes.push(holePath);
    }

    return shape;
  }

  function contourArea(flat) {
    let a = 0;
    for (let i = 0; i < flat.length; i += 2) {
      const j = (i + 2) % flat.length;
      a += flat[i] * flat[j + 1] - flat[j] * flat[i + 1];
    }
    return Math.abs(a) / 2;
  }

  // ── Build geometry from opentype.js font ──
  function buildOpentypeGeometry(text, font, depth, size) {
    const allShapes = [];
    const fontSize = size * 100;
    const scale = 1 / (fontSize * 0.8);

    for (let i = 0; i < text.length; i++) {
      const glyph = font.charToGlyph(text[i]);
      if (!glyph || !glyph.unicode) continue;
      const shape = glyphToShape(glyph, fontSize);
      if (shape) allShapes.push(shape);
    }

    if (allShapes.length === 0) return null;

    // Merge all glyph shapes into one compound geometry
    const geoms = allShapes.map(shape => {
      try {
        const g = new ExtrudeGeometry(shape, {
          depth: depth,
          bevelEnabled: true,
          bevelThickness: 0.03,
          bevelSize: 0.02,
          bevelSegments: 4,
        });
        return g;
      } catch (e) { return null; }
    }).filter(Boolean);

    if (geoms.length === 0) return null;

    // Merge via BufferGeometryUtils or manual merge
    if (geoms.length === 1) {
      const g = geoms[0];
      g.scale(scale, scale, 1);
      g.computeBoundingBox();
      if (g.boundingBox) {
        g.translate(
          -(g.boundingBox.max.x + g.boundingBox.min.x) / 2,
          -(g.boundingBox.max.y + g.boundingBox.min.y) / 2,
          -(g.boundingBox.max.z + g.boundingBox.min.z) / 2
        );
      }
      return g;
    }

    // Merge multiple geometries
    const mergedVerts = [];
    const mergedIdx = [];
    let vi = 0;
    geoms.forEach(g => {
      g.scale(scale, scale, 1);
      const pos = g.getAttribute('position');
      const idx = g.index;
      const startV = vi;
      for (let i = 0; i < pos.count; i++) {
        mergedVerts.push(pos.getX(i), pos.getY(i), pos.getZ(i));
        vi++;
      }
      if (idx) {
        for (let i = 0; i < idx.count; i++) {
          mergedIdx.push(startV + idx.getX(i));
        }
      }
      g.dispose();
    });

    const merged = new THREE.BufferGeometry();
    merged.setAttribute('position', new THREE.BufferAttribute(new Float32Array(mergedVerts), 3));
    merged.setIndex(mergedIdx);
    merged.computeVertexNormals();
    merged.computeBoundingBox();
    if (merged.boundingBox) {
      merged.translate(
        -(merged.boundingBox.max.x + merged.boundingBox.min.x) / 2,
        -(merged.boundingBox.max.y + merged.boundingBox.min.y) / 2,
        -(merged.boundingBox.max.z + merged.boundingBox.min.z) / 2
      );
    }
    return merged;
  }

  // ── Voxel fallback geometry (any system font) ──
  function buildVoxelGeometry(text, font, depth, size) {
    const res = CANVAS_RES;
    const c = document.createElement('canvas');
    c.width = res; c.height = res;
    const ctx = c.getContext('2d');
    ctx.fillStyle = '#fff';
    const pxSize = Math.round(res * 0.65);
    ctx.font = 'bold ' + pxSize + 'px "' + font + '", "Microsoft YaHei", "SimHei", sans-serif';
    ctx.textAlign = 'center';
    ctx.textBaseline = 'middle';
    ctx.fillText(text, res / 2, res / 2);
    const img = ctx.getImageData(0, 0, res, res);
    const alpha = new Float32Array(res * res);
    for (let i = 0; i < res * res; i++) alpha[i] = img.data[i * 4 + 3] / 255;

    const hz = depth / 2, s = size / 1.5;
    const verts = [], idx = [];
    let vi = 0;

    for (let y = 0; y < res - 1; y++) {
      for (let x = 0; x < res - 1; x++) {
        const a = alpha[y * res + x];
        if (a < 0.25) continue;
        const x0 = ((x / (res - 1)) - 0.5) * s;
        const x1 = (((x + 1) / (res - 1)) - 0.5) * s;
        const y0 = (0.5 - (y / (res - 1))) * s;
        const y1 = (0.5 - ((y + 1) / (res - 1))) * s;
        const h = hz * Math.min(1, a / 0.5);

        const tp = y > 0 ? alpha[(y - 1) * res + x] : 0;
        const bt = y < res - 2 ? alpha[(y + 1) * res + x] : 0;
        const lt = x > 0 ? alpha[y * res + (x - 1)] : 0;
        const rt = x < res - 2 ? alpha[y * res + (x + 1)] : 0;

        verts.push(x0, y0, h,  x1, y0, h,  x1, y1, h,  x0, y1, h);
        idx.push(vi, vi+1, vi+2, vi, vi+2, vi+3); vi += 4;
        verts.push(x0, y0, -h,  x1, y0, -h,  x1, y1, -h,  x0, y1, -h);
        idx.push(vi, vi+2, vi+1, vi, vi+3, vi+2); vi += 4;

        if (tp < 0.25) {
          verts.push(x0, y0, h, x1, y0, h, x1, y0, -h, x0, y0, -h);
          idx.push(vi, vi+2, vi+1, vi, vi+3, vi+2); vi += 4;
        }
        if (bt < 0.25) {
          verts.push(x0, y1, h, x1, y1, h, x1, y1, -h, x0, y1, -h);
          idx.push(vi, vi+1, vi+2, vi, vi+2, vi+3); vi += 4;
        }
        if (lt < 0.25) {
          verts.push(x0, y0, h, x0, y1, h, x0, y1, -h, x0, y0, -h);
          idx.push(vi, vi+2, vi+1, vi, vi+3, vi+2); vi += 4;
        }
        if (rt < 0.25) {
          verts.push(x1, y0, h, x1, y1, h, x1, y1, -h, x1, y0, -h);
          idx.push(vi, vi+1, vi+2, vi, vi+2, vi+3); vi += 4;
        }
      }
    }

    const geom = new THREE.BufferGeometry();
    geom.setAttribute('position', new THREE.BufferAttribute(new Float32Array(verts), 3));
    geom.setIndex(vi <= 65535 ? new Uint16Array(idx) : idx);
    geom.computeVertexNormals();
    return geom;
  }

  // ── Composite helpers (WebGL2) ──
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
    if (!gl.getShaderParameter(vs, gl.COMPILE_STATUS)) {
      console.warn('Text3D: VS compile error:', gl.getShaderInfoLog(vs));
    }
    const fs = gl.createShader(gl.FRAGMENT_SHADER);
    gl.shaderSource(fs, FS_COMP); gl.compileShader(fs);
    if (!gl.getShaderParameter(fs, gl.COMPILE_STATUS)) {
      console.warn('Text3D: FS compile error:', gl.getShaderInfoLog(fs));
    }
    compProg = gl.createProgram();
    gl.attachShader(compProg, vs); gl.attachShader(compProg, fs);
    gl.linkProgram(compProg);
    if (!gl.getProgramParameter(compProg, gl.LINK_STATUS)) {
      console.warn('Text3D: program link error:', gl.getProgramInfoLog(compProg));
    }
    gl.deleteShader(vs); gl.deleteShader(fs);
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

  // ── Create PBR material ──
  function createMaterial(params) {
    return new THREE.MeshStandardMaterial({
      color: new THREE.Color(params.color || '#ff9900'),
      roughness: params.roughness != null ? params.roughness : 0.35,
      metalness: params.metalness != null ? params.metalness : 0.1,
      emissive: new THREE.Color(params.emissive || '#000000'),
      emissiveIntensity: params.emissiveIntensity != null ? params.emissiveIntensity : 0,
    });
  }

  // ── Async CJK font load + mesh rebuild ──
  async function loadCJKAndRebuild(fontUrl, txt, depth, size, params) {
    const otFont = await loadCJKFont(fontUrl);
    cjkLoadPromise = null;
    if (!otFont) return;
    const geom = buildOpentypeGeometry(txt, otFont, depth, size);
    if (!geom) return;
    if (mesh) {
      mesh.geometry.dispose();
      mesh.material.dispose();
      scene.remove(mesh);
    }
    mesh = new THREE.Mesh(geom, createMaterial(params));
    scene.add(mesh);
  }

  // ── Update 3D scene (synchronous) ──
  function updateScene(params) {
    const txt = params.text || 'Hello';
    const depth = params.depth || 0.6;
    const size = params.size || 1.5;
    const font = params.font || 'Arial';
    const fontUrl = params.fontUrl || '';
    const key = txt + '|' + depth + '|' + size + '|' + params.color + '|' + params.roughness + '|' + params.metalness + '|' + params.emissive + '|' + params.emissiveIntensity + '|' + font + '|' + fontUrl;
    if (key === lastKey && mesh) return;
    lastKey = key;

    if (mesh) {
      mesh.geometry.dispose();
      mesh.material.dispose();
      scene.remove(mesh);
      mesh = null;
    }

    let geom = null;
    const isCJK = needsCJK(txt);

    // Try opentype.js for CJK vector paths
    if (isCJK && fontUrl && opentype) {
      if (cjkFont && cjkFontUrl === fontUrl) {
        geom = buildOpentypeGeometry(txt, cjkFont, depth, size);
      } else if (!cjkLoadPromise) {
        cjkLoadPromise = loadCJKAndRebuild(fontUrl, txt, depth, size, params);
      }
    }

    // Fallback to TextGeometry for Latin text
    if (!geom && !isCJK) {
      geom = new TextGeometry(txt, {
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
    }

    // Final fallback: voxel approach
    if (!geom) {
      geom = buildVoxelGeometry(txt, font, depth, size);
    }

    mesh = new THREE.Mesh(geom, createMaterial(params));
    scene.add(mesh);
  }

  // ── Register ──
  EffectRegistry.register({
    type: 'Text3D', category: 'canvas', icon: '🔤', color: '#ffab00',
    inputs: ['输入'], outputs: ['输出'],
    params: [
      { name: 'text', label: '文字', type: 'text', default: 'Hello' },
      { name: 'font', label: '字体名', type: 'text', default: 'Arial' },
      { name: 'fontUrl', label: '字体文件URL', type: 'text', default: '' },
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
      if (!renderer || !fontData) return dstIdx;

      try {
        updateScene(params);

        renderer.setSize(width, height, false);
        camera.aspect = width / height;
        camera.updateProjectionMatrix();

        const rotY = (params.rotY || 0) * Math.PI / 180;
        const rotX = (params.rotX || 0) * Math.PI / 180;
        const rotZ = (params.rotZ || 0) * Math.PI / 180;
        const ox = (params.offsetX || 0) * 1.5;
        const oy = (params.offsetY || 0) * 1.5;

        camera.position.set(ox, oy, 5);
        if (mesh) mesh.rotation.set(rotX, rotY, rotZ);

        const lx = params.lightX != null ? params.lightX : 0.5;
        const ly = params.lightY != null ? params.lightY : 0.8;
        const lz = params.lightZ != null ? params.lightZ : 1;
        const li = params.lightIntensity != null ? params.lightIntensity : 1.5;
        if (keyLight) { keyLight.position.set(lx, ly, lz); keyLight.intensity = li; }

        renderer.render(scene, camera);

        const t = ensureTex(gl, width, height);
        gl.bindTexture(gl.TEXTURE_2D, t);
        gl.pixelStorei(gl.UNPACK_FLIP_Y_WEBGL, true);
        gl.texImage2D(gl.TEXTURE_2D, 0, gl.RGBA, gl.RGBA, gl.UNSIGNED_BYTE, renderCanvas);
        gl.pixelStorei(gl.UNPACK_FLIP_Y_WEBGL, false);

        const comp = getCompRes(gl);
        gl.bindFramebuffer(gl.FRAMEBUFFER, fb[dstIdx]);
        gl.viewport(0, 0, width, height);
        gl.enable(gl.BLEND);
        gl.blendFunc(gl.ONE, gl.ONE_MINUS_SRC_ALPHA);
        gl.useProgram(comp.prog);
        gl.activeTexture(gl.TEXTURE0);
        gl.bindTexture(gl.TEXTURE_2D, t);
        gl.uniform1i(gl.getUniformLocation(comp.prog, 'u_tex'), 0);
        gl.bindVertexArray(comp.vao);
        gl.drawArrays(gl.TRIANGLES, 0, 6);
        gl.disable(gl.BLEND);
        gl.bindVertexArray(null);
      } catch (e) {
        console.warn('Text3D: render error', e);
      }
      return dstIdx;
    }
  });
})();

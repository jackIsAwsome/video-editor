// ── Effect registry ──────────────────────────────────
// Each effect file calls EffectRegistry.register({...}) to self-register.
// Order of loading determines sidebar display order.
window.EffectRegistry = (() => {
  const list = [];

  const FS_HEADER = `#version 300 es
precision highp float;
in vec2 v_texCoord; out vec4 fragColor;
uniform sampler2D u_tex; uniform vec2 u_res; uniform float u_time;`;

  return {
    register(def) {
      if (def.shader && !def.shader.startsWith('#version')) {
        def.shader = def.shader.replace(/\buniform\s+(float|sampler2D|vec2)\s+u_(tex|res|time)\s*;\s*/g, '');
        def.shader = FS_HEADER + def.shader;
      }
      // Compile renderSrc string into render function
      if (def.renderSrc && !def.render) {
        try { def.render = new Function('ctx', def.renderSrc); }
        catch (e) { console.warn('Failed to compile renderSrc for', def.type, e); }
      }
      // Normalize geometry vertices to Float32Array
      if (def.geometry && Array.isArray(def.geometry.vertices)) {
        def.geometry.vertices = new Float32Array(def.geometry.vertices);
      }
      list.push(def);
    },

    unregister(type) {
      const idx = list.findIndex(e => e.type === type);
      if (idx >= 0) list.splice(idx, 1);
    },

    all() { return list; },

    nodeDefs() {
      const defs = {};
      list.forEach(e => {
        defs[e.type] = {
          category: e.category,
          icon: e.icon,
          color: e.color,
          inputs: e.inputs,
          outputs: e.outputs,
          params: e.params || []
        };
      });
      return defs;
    },

    getRender(type) {
      const e = list.find(e => e.type === type);
      return e ? e.render : null;
    },

    getRenderSrc(type) {
      const e = list.find(e => e.type === type);
      return e ? e.renderSrc : null;
    },

    getVS(shaderName) {
      const e = list.find(e => e.shaderName === shaderName);
      return e ? e.vs : null;
    },

    getGeometry(shaderName) {
      const e = list.find(e => e.shaderName === shaderName);
      return e ? e.geometry : null;
    },

    shaders() {
      const shaders = {};
      list.forEach(e => { if (e.shaderName) shaders[e.shaderName] = e.shader; });
      return shaders;
    },

    shaderMap() {
      const map = {};
      list.forEach(e => { if (e.shaderName) map[e.type] = e.shaderName; });
      return map;
    },

    // Group effects by category for sidebar rendering
    sidebarGroups() {
      const groups = [
        { key: 'basic', label: '📋 基本节点', items: [] },
        { key: 'filter', label: '🎨 CSS 滤镜', items: [] },
        { key: 'grading', label: '🎬 LUT 调色', items: [] },
        { key: 'canvas', label: '🖼️ Canvas 特效', items: [] },
      ];
      const groupMap = { basic: 0, filter: 1, grading: 2, canvas: 3 };
      list.forEach(e => {
        const g = groupMap[e.category] !== undefined ? groupMap[e.category] : 2;
        groups[g].items.push(e);
      });
      return groups.filter(g => g.items.length > 0);
    }
  };
})();

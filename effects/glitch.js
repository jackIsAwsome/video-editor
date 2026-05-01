EffectRegistry.register({
  type:'Glitch', category:'canvas', icon:'⚡', color:'#3e0000', inputs:['输入'], outputs:['输出'],
  params:[{name:'glitch', label:'故障强度', min:0, max:1, step:0.01, default:0.4, unit:''}],
  shaderName:'glitch',
  shader:`uniform float u_glitch; uniform float u_time;
float rnd(float x){return fract(sin(x*127.1)*43758.5453);}
void main(){vec2 uv=v_texCoord;float slice=floor(uv.y*120.);
float shift=rnd(slice+floor(u_time*30.))*u_glitch*.15*(rnd(slice+u_time)>0.85?1.:0.);
fragColor=texture(u_tex,vec2(uv.x+shift,uv.y));}`
});

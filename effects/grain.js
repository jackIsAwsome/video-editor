EffectRegistry.register({
  type:'Grain', category:'canvas', icon:'📺', color:'#4e342e', inputs:['输入'], outputs:['输出'],
  params:[{name:'grain', label:'颗粒强度', min:0, max:1, step:0.01, default:0.3, unit:''}],
  shaderName:'grain',
  shader:`uniform float u_grain; uniform float u_time;
float rnd(vec2 p){return fract(sin(dot(p,vec2(12.9898,78.233)))*43758.5453);}
void main(){vec4 c=texture(u_tex,v_texCoord);float n=(rnd(v_texCoord*u_res+u_time)-.5)*u_grain;fragColor=vec4(c.rgb+n,c.a);}`
});

EffectRegistry.register({
  type:'NoiseRGB', category:'canvas', icon:'✨', color:'#4527a0', inputs:['输入'], outputs:['输出'],
  params:[{name:'noisergb', label:'噪波强度', min:0, max:1, step:0.01, default:0.25, unit:''}],
  shaderName:'noisergb',
  shader:`uniform float u_noisergb; uniform float u_time;
float rnd(vec2 p){return fract(sin(dot(p,vec2(12.9898,78.233)))*43758.5453);}
void main(){vec4 c=texture(u_tex,v_texCoord);vec2 uv=v_texCoord*u_res;
float nr=(rnd(uv+u_time)-.5)*u_noisergb*2.;
float ng=(rnd(uv+u_time+17.)-.5)*u_noisergb*2.;
float nb=(rnd(uv+u_time+31.)-.5)*u_noisergb*2.;
fragColor=vec4(clamp(c.rgb+vec3(nr,ng,nb),0.,1.),c.a);}`
});

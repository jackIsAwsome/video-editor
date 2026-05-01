EffectRegistry.register({
  type:'Vignette', category:'canvas', icon:'🌑', color:'#311b92', inputs:['输入'], outputs:['输出'],
  params:[{name:'vignette', label:'暗角强度', min:0, max:1, step:0.01, default:0.7, unit:''}],
  shaderName:'vignette',
  shader:`uniform float u_vignette;
void main(){vec4 c=texture(u_tex,v_texCoord);vec2 uv=v_texCoord-.5;float d=length(uv)*1.5;float v=smoothstep(.4,1.2,d)*u_vignette;fragColor=vec4(c.rgb*(1.-v),c.a);}`
});

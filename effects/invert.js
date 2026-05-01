EffectRegistry.register({
  type:'Invert', category:'filter', icon:'🔲', color:'#263238', inputs:['输入'], outputs:['输出'],
  params:[{name:'invert', label:'反相强度', min:0, max:1, step:0.01, default:0.8, unit:''}],
  shaderName:'invert',
  shader:`uniform float u_invert;
void main(){vec4 c=texture(u_tex,v_texCoord);fragColor=vec4(mix(c.rgb,1.-c.rgb,u_invert),c.a);}`
});

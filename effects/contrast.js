EffectRegistry.register({
  type:'Contrast', category:'filter', icon:'◑', color:'#6a1b9a', inputs:['输入'], outputs:['输出'],
  params:[{name:'contrast', label:'对比度', min:0.5, max:3, step:0.01, default:1.3, unit:''}],
  shaderName:'contrast',
  shader:`uniform float u_contrast;
void main(){vec4 c=texture(u_tex,v_texCoord);fragColor=vec4((c.rgb-.5)*u_contrast+.5,c.a);}`
});

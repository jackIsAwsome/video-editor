EffectRegistry.register({
  type:'Opacity', category:'filter', icon:'👁️', color:'#37474f', inputs:['输入'], outputs:['输出'],
  params:[{name:'opacity', label:'不透明度', min:0, max:1, step:0.01, default:0.7, unit:''}],
  shaderName:'opacity',
  shader:`uniform float u_opacity;
void main(){vec4 c=texture(u_tex,v_texCoord);fragColor=vec4(c.rgb,c.a*u_opacity);}`
});

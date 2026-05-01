EffectRegistry.register({
  type:'Brightness', category:'filter', icon:'☀️', color:'#e65100', inputs:['输入'], outputs:['输出'],
  params:[{name:'brightness', label:'亮度', min:0.5, max:3, step:0.01, default:1.2, unit:''}],
  shaderName:'brightness',
  shader:`uniform float u_brightness;
void main(){vec4 c=texture(u_tex,v_texCoord);fragColor=vec4(c.rgb*u_brightness,c.a);}`
});

EffectRegistry.register({
  type:'Grayscale', category:'filter', icon:'⬜', color:'#546e7a', inputs:['输入'], outputs:['输出'],
  params:[{name:'grayscale', label:'灰度强度', min:0, max:1, step:0.01, default:0.8, unit:''}],
  shaderName:'grayscale',
  shader:`uniform float u_grayscale;
void main(){vec4 c=texture(u_tex,v_texCoord);float g=dot(c.rgb,vec3(.299,.587,.114));fragColor=vec4(mix(c.rgb,vec3(g),u_grayscale),c.a);}`
});

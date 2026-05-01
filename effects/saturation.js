EffectRegistry.register({
  type:'Saturation', category:'filter', icon:'🌈', color:'#4a148c', inputs:['输入'], outputs:['输出'],
  params:[{name:'saturate', label:'饱和度', min:0, max:3, step:0.01, default:1.5, unit:''}],
  shaderName:'saturate',
  shader:`uniform float u_saturate;
void main(){vec4 c=texture(u_tex,v_texCoord);float l=dot(c.rgb,vec3(.2126,.7152,.0722));fragColor=vec4(mix(vec3(l),c.rgb,u_saturate),c.a);}`
});

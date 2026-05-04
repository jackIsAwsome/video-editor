EffectRegistry.register({
  type:'Warm', category:'grading', icon:'🔶', color:'#f57c00', inputs:['输入'], outputs:['输出'],
  params:[{name:'intensity', label:'强度', min:0, max:1, step:0.01, default:0.6, unit:''}],
  shaderName:'warm',
  shader:`uniform float u_intensity;
vec3 warmTone(vec3 c){
  float l=dot(c,vec3(.299,.587,.114));
  return vec3(c.r*1.15+.04,c.g*1.05+.02,c.b*.85-.02)+l*.08;
}
void main(){vec4 c=texture(u_tex,v_texCoord);
fragColor=vec4(mix(c.rgb,warmTone(c.rgb),u_intensity),c.a);}`
});

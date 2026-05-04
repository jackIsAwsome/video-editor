EffectRegistry.register({
  type:'Cool', category:'grading', icon:'🔵', color:'#1565c0', inputs:['输入'], outputs:['输出'],
  params:[{name:'intensity', label:'强度', min:0, max:1, step:0.01, default:0.6, unit:''}],
  shaderName:'cool',
  shader:`uniform float u_intensity;
vec3 coolTone(vec3 c){
  float l=dot(c,vec3(.299,.587,.114));
  return vec3(c.r*.85-.02,c.g*1.0,c.b*1.18+.04)+l*.05;
}
void main(){vec4 c=texture(u_tex,v_texCoord);
fragColor=vec4(mix(c.rgb,coolTone(c.rgb),u_intensity),c.a);}`
});

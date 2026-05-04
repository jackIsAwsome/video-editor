EffectRegistry.register({
  type:'TealOrange', category:'grading', icon:'🟠', color:'#00897b', inputs:['输入'], outputs:['输出'],
  params:[{name:'intensity', label:'强度', min:0, max:1, step:0.01, default:0.7, unit:''}],
  shaderName:'tealOrange',
  shader:`uniform float u_intensity;
vec3 tealOrange(vec3 c,float t){
  float l=dot(c,vec3(.299,.587,.114));
  vec3 teal=mix(c,vec3(l*.3,l*.7,l*.85),.5);
  vec3 orange=mix(c,vec3(l*1.35,l*.75,l*.15),.5);
  float w=smoothstep(.2,.8,l);
  return mix(teal,orange,w);
}
void main(){vec4 c=texture(u_tex,v_texCoord);
fragColor=vec4(mix(c.rgb,tealOrange(c.rgb,u_intensity),u_intensity),c.a);}`
});

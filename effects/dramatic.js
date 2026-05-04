EffectRegistry.register({
  type:'Dramatic', category:'grading', icon:'🎬', color:'#263238', inputs:['输入'], outputs:['输出'],
  params:[{name:'intensity', label:'强度', min:0, max:1, step:0.01, default:0.7, unit:''}],
  shaderName:'dramatic',
  shader:`uniform float u_intensity;
vec3 dramaticTone(vec3 c){
  float l=dot(c,vec3(.299,.587,.114));
  // increase contrast, crush blacks
  c.rgb=smoothstep(.12,.88,c.rgb);
  // boost saturation
  c.rgb=mix(c.rgb,mix(c.rgb,normalize(c.rgb+.001)*l,1.3-l*.3),.4);
  // blue shadows, warm highlights
  float w=smoothstep(.15,.75,l);
  vec3 shadow=vec3(l*.55,l*.8,l*1.05);
  vec3 highlight=vec3(l*1.25,l*.95,l*.55);
  c.rgb+=mix(shadow,highlight,w)*.12;
  return c.rgb;
}
void main(){vec4 c=texture(u_tex,v_texCoord);
fragColor=vec4(mix(c.rgb,dramaticTone(c.rgb),u_intensity),c.a);}`
});

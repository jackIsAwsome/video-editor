EffectRegistry.register({
  type:'Film', category:'grading', icon:'🎞️', color:'#5d4037', inputs:['输入'], outputs:['输出'],
  params:[{name:'intensity', label:'强度', min:0, max:1, step:0.01, default:0.7, unit:''}],
  shaderName:'film',
  shader:`uniform float u_intensity;
vec3 filmTone(vec3 c){
  float l=dot(c,vec3(.299,.587,.114));
  // S-curve contrast
  c.rgb=smoothstep(.08,.92,c.rgb);
  // slight desaturation
  c.rgb=mix(c.rgb,vec3(l),.15);
  // lift blacks slightly
  c.rgb=mix(c.rgb,vec3(.03),.06);
  // subtle warmth
  c.rgb*=vec3(1.04,1.0,.92);
  return c.rgb;
}
void main(){vec4 c=texture(u_tex,v_texCoord);
fragColor=vec4(mix(c.rgb,filmTone(c.rgb),u_intensity),c.a);}`
});

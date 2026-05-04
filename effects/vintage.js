EffectRegistry.register({
  type:'Vintage', category:'grading', icon:'📷', color:'#795548', inputs:['输入'], outputs:['输出'],
  params:[{name:'intensity', label:'强度', min:0, max:1, step:0.01, default:0.65, unit:''}],
  shaderName:'vintage',
  shader:`uniform float u_intensity;
vec3 vintageTone(vec3 c){
  float l=dot(c,vec3(.299,.587,.114));
  // lift blacks
  c.rgb=mix(c.rgb,vec3(.05),.08);
  // warm yellow tint
  c.rgb*=vec3(1.12,.98,.82);
  // desaturate
  c.rgb=mix(c.rgb,vec3(l),.35);
  // slight vignette-like darkening preserved
  return c.rgb;
}
void main(){vec4 c=texture(u_tex,v_texCoord);
fragColor=vec4(mix(c.rgb,vintageTone(c.rgb),u_intensity),c.a);}`
});

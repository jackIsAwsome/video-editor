EffectRegistry.register({
  type:'Sepia', category:'filter', icon:'🟤', color:'#3e2723', inputs:['输入'], outputs:['输出'],
  params:[{name:'sepia', label:'怀旧强度', min:0, max:1, step:0.01, default:0.7, unit:''}],
  shaderName:'sepia',
  shader:`uniform float u_sepia;
void main(){vec4 c=texture(u_tex,v_texCoord);float g=dot(c.rgb,vec3(.299,.587,.114));
vec3 s=vec3(g*1.2,g*.9,g*.7);fragColor=vec4(mix(c.rgb,s,u_sepia),c.a);}`
});

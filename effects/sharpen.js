EffectRegistry.register({
  type:'Sharpen', category:'canvas', icon:'🔺', color:'#bf360c', inputs:['输入'], outputs:['输出'],
  params:[{name:'sharpen', label:'锐化强度', min:1, max:9, step:0.5, default:5, unit:''}],
  shaderName:'sharpen',
  shader:`uniform float u_sharpen;
void main(){vec2 t=1./u_res;vec4 c=texture(u_tex,v_texCoord);
vec4 n=texture(u_tex,v_texCoord+vec2(0.,-t.y))+texture(u_tex,v_texCoord+vec2(0.,t.y))
+texture(u_tex,v_texCoord+vec2(-t.x,0.))+texture(u_tex,v_texCoord+vec2(t.x,0.));
float a=(u_sharpen-1.)/4.;fragColor=vec4(clamp(c.rgb*(1.+a*4.)-n.rgb*a,0.,1.),c.a);}`
});

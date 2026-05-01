EffectRegistry.register({
  type:'Scanlines', category:'canvas', icon:'📟', color:'#263238', inputs:['输入'], outputs:['输出'],
  params:[{name:'scanlines', label:'扫描线强度', min:0, max:1, step:0.01, default:0.4, unit:''}],
  shaderName:'scanlines',
  shader:`uniform float u_scanlines;
void main(){vec4 c=texture(u_tex,v_texCoord);float s=sin(v_texCoord.y*u_res.y*3.14159)*.5+.5;float l=mix(1.,s*.6+.4,u_scanlines);fragColor=vec4(c.rgb*l,c.a);}`
});

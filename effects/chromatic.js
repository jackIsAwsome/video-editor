EffectRegistry.register({
  type:'Chromatic', category:'canvas', icon:'🌈', color:'#880e4f', inputs:['输入'], outputs:['输出'],
  params:[{name:'chromatic', label:'色差偏移', min:0, max:10, step:0.5, default:3, unit:'px'}],
  shaderName:'chromatic',
  shader:`uniform float u_chromatic;
void main(){float o=u_chromatic/u_res.x;
float r=texture(u_tex,vec2(v_texCoord.x-o,v_texCoord.y)).r;
float g=texture(u_tex,v_texCoord).g;
float b=texture(u_tex,vec2(v_texCoord.x+o,v_texCoord.y)).b;
fragColor=vec4(r,g,b,texture(u_tex,v_texCoord).a);}`
});

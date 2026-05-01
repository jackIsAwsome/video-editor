EffectRegistry.register({
  type:'Pixelate', category:'canvas', icon:'🔲', color:'#00695c', inputs:['输入'], outputs:['输出'],
  params:[{name:'pixelate', label:'像素大小', min:2, max:40, step:1, default:8, unit:'px'}],
  shaderName:'pixelate',
  shader:`uniform float u_pixelate;
void main(){vec2 uv=v_texCoord;float s=max(1.,u_pixelate);vec2 b=floor(uv*u_res/s)*s/u_res;fragColor=texture(u_tex,b);}`
});

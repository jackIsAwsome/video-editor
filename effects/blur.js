EffectRegistry.register({
  type: 'Blur',
  category: 'filter',
  icon: '🔵',
  color: '#1565c0',
  inputs: ['输入'], outputs: ['输出'],
  params: [{name:'blur', label:'模糊半径', min:0, max:20, step:0.5, default:4, unit:'px'}],
  shaderName: 'blur',
  shader: `uniform float u_blur;
void main(){vec2 d=vec2(u_blur)/u_res;vec4 c=vec4(0.);
for(int x=-3;x<=3;x++)for(int y=-3;y<=3;y++)c+=texture(u_tex,v_texCoord+vec2(float(x),float(y))*d);
fragColor=c/49.;}`
});

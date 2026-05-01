EffectRegistry.register({
  type:'FlipH', category:'canvas', icon:'↔️', color:'#1a237e', inputs:['输入'], outputs:['输出'],
  shaderName:'flipH',
  shader:`void main(){fragColor=texture(u_tex,vec2(1.-v_texCoord.x,v_texCoord.y));}`
});

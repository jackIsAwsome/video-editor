EffectRegistry.register({
  type:'HueRotate', category:'filter', icon:'🎨', color:'#004d40', inputs:['输入'], outputs:['输出'],
  params:[{name:'hue', label:'色相旋转', min:0, max:360, step:1, default:90, unit:'deg'}],
  shaderName:'hue-rotate',
  shader:`uniform float u_hue;
void main(){vec4 c=texture(u_tex,v_texCoord);float a=radians(u_hue);float cs=cos(a),sn=sin(a);
mat3 m=mat3(.213+.787*cs-.213*sn,.213-.213*cs+.143*sn,.213-.213*cs-.787*sn,
.715-.715*cs-.715*sn,.715+.285*cs+.140*sn,.715-.715*cs+.715*sn,
.072-.072*cs+.928*sn,.072-.072*cs-.283*sn,.072+.928*cs+.072*sn);
fragColor=vec4(m*c.rgb,c.a);}`
});

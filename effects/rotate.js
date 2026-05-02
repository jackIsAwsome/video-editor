EffectRegistry.register({
  type:'Rotate', category:'canvas', icon:'🔄', color:'#ff6f00', inputs:['输入'], outputs:['输出'],
  params:[
    {name:'angle', label:'旋转角度', min:-180, max:180, step:0.5, default:0, unit:'°'},
    {name:'scale', label:'缩放', min:0.3, max:1.5, step:0.01, default:0.85, unit:''},
    {name:'offsetX', label:'水平偏移', min:-1, max:1, step:0.005, default:0, unit:''},
    {name:'offsetY', label:'垂直偏移', min:-1, max:1, step:0.005, default:0, unit:''}
  ],
  shaderName:'rotate',

  // Custom vertex shader — fullscreen quad, pre-computes rotation trig
  vs:`#version 300 es
in vec2 a_position;
in vec2 a_texCoord;
out vec2 v_texCoord;
out vec2 v_rot;
uniform float u_angle;
void main(){
  gl_Position=vec4(a_position,0.,1.);
  v_texCoord=a_texCoord;
  float rad=radians(u_angle);
  v_rot=vec2(cos(rad),sin(rad));
}`,

  // Custom geometry — explicit quad
  geometry:{
    vertices:new Float32Array([
      -1,-1, 0,0,
       1,-1, 1,0,
      -1, 1, 0,1,
      -1, 1, 0,1,
       1,-1, 1,0,
       1, 1, 1,1,
    ]),
    attributes:[
      {location:0, size:2, type:'FLOAT', offset:0},
      {location:1, size:2, type:'FLOAT', offset:8},
    ],
    stride:16,
    vertexCount:6,
    drawMode:'TRIANGLES'
  },

  // Fragment shader — per-pixel UV rotation with aspect-ratio correction & offset
  shader:`uniform float u_angle; uniform float u_scale; uniform float u_offsetX; uniform float u_offsetY;
in vec2 v_rot;
void main(){
  vec2 uv=v_texCoord-0.5;
  float ar=u_res.x/u_res.y;
  uv.x*=ar;
  uv+=vec2(u_offsetX*ar, -u_offsetY);
  uv=vec2(uv.x*v_rot.x-uv.y*v_rot.y, uv.x*v_rot.y+uv.y*v_rot.x);
  uv/=u_scale;
  uv.x/=ar;
  uv+=0.5;
  fragColor=texture(u_tex,uv);
}`
});

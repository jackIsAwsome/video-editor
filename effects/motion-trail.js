EffectRegistry.register({
  type:'MotionTrail', category:'canvas', icon:'👻', color:'#00bcd4', inputs:['输入'], outputs:['输出'],
  params:[
    {name:'decay', label:'衰减', min:0.6, max:0.95, step:0.01, default:0.85, unit:''},
    {name:'opacity', label:'透明度', min:0.3, max:1, step:0.05, default:0.8, unit:''},
    {name:'angle', label:'方向', min:0, max:360, step:1, default:0, unit:'°'}
  ],
  shaderName:'motiontrail',
  shader:`uniform float u_decay; uniform float u_opacity; uniform float u_pass; uniform float u_angle;
void main(){
  vec2 uv=v_texCoord;
  float rad=radians(u_angle);
  vec2 dir=vec2(cos(rad),sin(rad));
  float off=(1.-u_decay)*.025*u_pass;
  vec4 c=texture(u_tex,uv+dir*off);
  float alpha=mix(1.,.3,u_pass/5.);
  fragColor=c*alpha*u_opacity;
}`,
  render(ctx) {
    const passes = 6;
    const { renderPass, fb, fbTextures, inputTex, params } = ctx;
    const u = { decay: params.decay, opacity: params.opacity, angle: params.angle, pass: 0 };
    // Start ping-pong on the FBO that does NOT hold inputTex (avoids feedback loop)
    const startIdx = (inputTex === fbTextures[0]) ? 1 : 0;
    renderPass(u, inputTex, fb[startIdx]);
    for (let p = 1; p < passes; p++) {
      u.pass = p;
      var src = fbTextures[(startIdx + p - 1) & 1];
      var dst = fb[(startIdx + p) & 1];
      renderPass(u, src, dst);
    }
    return (startIdx + passes - 1) & 1;
  }
});

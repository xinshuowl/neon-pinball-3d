// Pose registration uses one visually neutral palette pixel per animation frame.
// The SDL image remains authoritative (including disappearing balls and resets).
export function trackSprites(gl, poses, onFrame) {
  const ball=new Float32Array([-50,-50,0]), flips=new Float32Array(8), caps=new Float32Array(28);
  const upload=gl.texSubImage2D.bind(gl); let dirty=false;
  gl.texSubImage2D=function(...a){
    if(a[4]===600 && a[5]===416 && a[8] instanceof Uint8Array){
      const data=a[8],code=(x,y)=>{let k=(y*600+x)*4;return data[k]===194&&data[k+2]===173?data[k+1]-179:-1};
      ball[2]=0;
      for(let k=0;k<600*416*4;k+=4){if(data[k]!==194||data[k+2]!==173)continue;const f=data[k+1]-179;if(f<0||f>6)continue;const i=k>>2;ball.set([i%600+.5,Math.floor(i/600)+.5,(9+f)*.48]);break;}
      poses.flips.forEach((frames,side)=>{flips.fill(-50,4*side,4*side+4);for(const [x,y,...ends] of frames){if(code(x,y)===7){flips.set(ends,side*4);break;}}});
      poses.caps.forEach(([x,y,r],i)=>{let on=false;for(let j=-1;j<=1;j++) for(let k=-1;k<=1;k++)on ||= code(x+k,y+j)===8;caps.set([x+.5,y+.5,r,on?1:0],4*i)});onFrame?.({ball,flips,caps,data});dirty=true;
    }return upload(...a);
  };
  return prog=>{const b=gl.getUniformLocation(prog,'u_ball'),f=gl.getUniformLocation(prog,'u_flip[0]'),c=gl.getUniformLocation(prog,'u_cap[0]');return ()=>{if(!dirty)return;gl.uniform3fv(b,ball);gl.uniform4fv(f,flips);gl.uniform4fv(c,caps);dirty=false;};};
}
export const uniforms=`uniform vec3 u_ball; uniform vec4 u_flip[2],u_cap[7];`;
export const paint=`
 vec2 pt=v_texCoord*grid;
 // Restore live display glyphs even when they match the first reference frame.
 if(pt.x>=386. && pt.x<589. && pt.y>=8. && pt.y<407.){
   gl_FragColor.rgb=texture2D(u_art,v_texCoord).rgb;
   bool digits=(pt.x>=553. && pt.x<568. && pt.y>=152. && pt.y<174.) || (pt.y>=197. && pt.y<219. && ((pt.x>=403. && pt.x<418.) || (pt.x>=433. && pt.x<568.)));
   bool message=(pt.x>=398. && pt.x<578. && ((pt.y>=230. && pt.y<270.) || (pt.y>=303. && pt.y<388.)));
   if(digits || message){float lum=max(motion.r,max(motion.g,motion.b));gl_FragColor.rgb=vec3(.70,.64,1.)*min(1.,lum*1.55);}
 }
 for(int i=0;i<7;i++){
  vec4 cap=u_cap[i];vec2 q=(pt-cap.xy)/vec2(cap.z,cap.z*.88);float r=length(q);
  if(r<1.05){float a=atan(q.y,q.x);vec3 rim=mix(vec3(.23,.23,.3),vec3(.93,.87,.74),.5+.5*cos(a+1.1));
   vec3 enamel=mix(vec3(.93,.91,.81),vec3(.84,.12,.07),smoothstep(.18,.34,cos(a*4.+.65)));
   if(i>=4)enamel=mix(vec3(.83,.82,.85),vec3(.23,.19,.53),smoothstep(.18,.34,cos(a*4.+.65)));
   vec3 c=mix(rim,enamel,1.-smoothstep(.72,.77,r));c=mix(c,vec3(.09,.19,.37),1.-smoothstep(.32,.39,r));
   c+=vec3(.20)*exp(-18.*dot(q+vec2(.3,.35),q+vec2(.3,.35)));c=mix(c,vec3(1.,.85,.40),cap.w*(.75-.32*min(r,1.)));
   gl_FragColor.rgb=mix(gl_FragColor.rgb,c,1.-smoothstep(.94,1.04,r));}}
 for(int i=0;i<2;i++){
  vec4 pose=u_flip[i];vec2 axis=pose.zw-pose.xy;float t=clamp(dot(pt-pose.xy,axis)/max(dot(axis,axis),.01),0.,1.);
  vec2 n=pt-mix(pose.xy,pose.zw,t);float r=length(n),w=mix(6.2,3.4,t);if(r<w+.45){vec3 c=mix(vec3(.78,.24,.23),vec3(.96,.92,.83),1.-smoothstep(w-2.4,w-1.4,r));
   c*=clamp(1.-.14*n.y/w,.78,1.12);gl_FragColor.rgb=mix(gl_FragColor.rgb,c,1.-smoothstep(w-.35,w+.45,r));}}
 if(u_ball.z>0.){vec2 q=(pt-u_ball.xy)/u_ball.z;float rr=dot(q,q);if(rr<1.12){vec3 n=vec3(q,sqrt(max(0.,1.-rr)));float v=dot(n,normalize(vec3(-.35,-.7,.7)));vec3 chrome=mix(vec3(.14,.19,.26),vec3(.76,.84,.92),smoothstep(-.32,.52,v));chrome+=vec3(.7)*pow(max(0.,v),25.);gl_FragColor.rgb=mix(gl_FragColor.rgb,chrome,1.-smoothstep(.88,1.08,rr));}}
`;

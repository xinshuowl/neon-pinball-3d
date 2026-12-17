import {trackSprites, uniforms, paint} from './classic-sprites.js';
// SDL uploads the complete 600 x 416 BGRA game surface. Replace only pixels
// that still match the authored reference; changed lamps, sprites, score and
// messages stay live. This hook is scoped to this game's WebGL context.
export async function installHD(canvas, toggle) {
  const images = await Promise.all(['reference.png', 'playfield.webp'].map(async name => {
    const image = new Image(); image.src = '/public/hd/' + name; await image.decode(); return image;
  }));
  const poses=await (await fetch('/public/hd/poses.json')).json();
  const getContext = canvas.getContext.bind(canvas);
  canvas.getContext = function(type, options) {
    const gl = getContext(type, options);
    if (!gl || !type.includes('webgl') || gl.getParameter(gl.MAX_TEXTURE_SIZE) < images[1].width) return gl;
    canvas.getContext = getContext;
    const units = [5,6]; const prevUnit = gl.getParameter(gl.ACTIVE_TEXTURE);
    images.forEach((image, i) => {
      gl.activeTexture(gl.TEXTURE0 + units[i]); gl.bindTexture(gl.TEXTURE_2D, gl.createTexture());
      gl.texImage2D(gl.TEXTURE_2D, 0, gl.RGB, gl.RGB, gl.UNSIGNED_BYTE, image);
      for(const p of [gl.TEXTURE_WRAP_S,gl.TEXTURE_WRAP_T]) gl.texParameteri(gl.TEXTURE_2D,p,gl.CLAMP_TO_EDGE);
      for(const p of [gl.TEXTURE_MIN_FILTER,gl.TEXTURE_MAG_FILTER]) gl.texParameteri(gl.TEXTURE_2D,p,i?gl.LINEAR:gl.NEAREST);
    }); gl.activeTexture(prevUnit);
    const source = gl.shaderSource.bind(gl), use = gl.useProgram.bind(gl), programs = new WeakMap();
    const bindSprites=trackSprites(gl,poses); const sync=new WeakMap();
    gl.shaderSource = (shader, code) => {
      if (code.includes('gl_FragColor.r = abgr.b')) {
        code = code.replace('precision mediump float;', 'precision highp float; uniform sampler2D u_ref, u_art; uniform float u_hd; ' + uniforms);
        code = code.replace('gl_FragColor *= u_color;', `if(u_hd > 0.5){
          vec2 grid = vec2(600.,416.); vec2 uv = (floor(v_texCoord*grid)+0.5)/grid;
          vec3 live = texture2D(u_texture,uv).bgr;
          vec3 delta = abs(live-texture2D(u_ref,uv).rgb);
          float original = 1.-step(0.008,max(max(delta.r,delta.g),delta.b));
          // SDL may use nearest filtering. Reconstruct moving edges explicitly.
          vec2 pos = v_texCoord*grid-0.5, base = (floor(pos)+0.5)/grid;
          vec2 f = smoothstep(vec2(0.),vec2(1.),fract(pos)), dx = vec2(1./600.,0.), dy=vec2(0.,1./416.);
          vec3 motion = mix(mix(texture2D(u_texture,base).bgr,texture2D(u_texture,base+dx).bgr,f.x),
                            mix(texture2D(u_texture,base+dy).bgr,texture2D(u_texture,base+dx+dy).bgr,f.x),f.y);
          gl_FragColor.rgb = mix(motion,texture2D(u_art,v_texCoord).rgb,original);
          ${paint}
        } gl_FragColor *= u_color;`);
      } source(shader,code);
    };
    let active; const quality=()=>{const loc=active&&programs.get(active);if(loc)gl.uniform1f(loc,toggle.checked?1:0)};
    gl.useProgram = program => {
      use(program); active=program; if(!program)return;
      if(!programs.has(program)){
        const loc=gl.getUniformLocation(program,'u_hd');programs.set(program,loc);
        if(loc){sync.set(program,bindSprites(program));gl.uniform1i(gl.getUniformLocation(program,'u_ref'),units[0]);gl.uniform1i(gl.getUniformLocation(program,'u_art'),units[1]);toggle.disabled=false;}
      }quality();
    };
    for(const name of ['drawArrays','drawElements']){const draw=gl[name].bind(gl);gl[name]=(...args)=>{if(active && toggle.checked)sync.get(active)?.();return draw(...args);};}
    toggle.addEventListener('change',quality);
    return gl;
  };
}

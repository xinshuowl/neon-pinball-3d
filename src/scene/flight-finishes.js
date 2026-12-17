import * as T from 'three';
import { TAU, texture, steel } from './rog-hardware.js';

// Studio in linear radiance, generated once. Long strip lights need dark gaps
// between them: a uniformly bright sky turns chrome into chalky white plastic.
export function studio(scene) {
  const w = 512,
    h = 256,
    pixels = new Uint16Array(w * h * 4);
  // Position and size in a lat/long panorama, followed by linear RGB intensity.
  const cards = [
    [0.17, 0.746, 0.216, 0.049, 3.9, 3.52, 2.95],
    [0.17, 0.705, 0.215, 0.009, 6.6, 5.5, 4.2],
    [0.622, 0.789, 0.14, 0.084, 3.06, 3.87, 5.1],
    [0.723, 0.7, 0.014, 0.224, 3, 4.1, 5.6],
    [0.4, 0.622, 0.022, 0.159, 5.36, 5.94, 6.45],
    [0.879, 0.656, 0.113, 0.012, 3.7, 2.6, 1.5],
    [0.08, 0.511, 0.112, 0.014, 2.8, 0.4, 0.08],
    [0.29, 0.47, 0.156, 0.025, 0.08, 0.62, 1.25],
    [0.527, 0.506, 0.117, 0.009, 3.74, 1.07, 0.19],
    [0.759, 0.486, 0.17, 0.011, 0.17, 1.5, 2],
    [0.945, 0.55, 0.055, 0.074, 1.95, 2.7, 3.1],
    [0.337, 0.36, 0.104, 0.014, 0.9, 1.4, 1.99],
  ];
  for (let j = 0; j < h; j++)
    for (let i = 0; i < w; i++) {
      const u = i / w,
        v = j / h,
        sky = Math.max(0, (v - 0.49) * 2);
      let r = 0.012 + 0.18 * sky,
        g = 0.019 + 0.235 * sky,
        b = 0.042 + 0.32 * sky;
      for (const [x, y, width, height, red, green, blue] of cards) {
        const edge = Math.max(Math.abs(u - x) - width * 0.5, Math.abs(v - y) - height * 0.5);
        const a = Math.max(0, Math.min(1, 0.66 - edge * 194));
        r += red * a;
        g += green * a;
        b += blue * a;
      }
      const k = (j * w + i) * 4;
      pixels[k] = T.DataUtils.toHalfFloat(r);
      pixels[k + 1] = T.DataUtils.toHalfFloat(g);
      pixels[k + 2] = T.DataUtils.toHalfFloat(b);
      pixels[k + 3] = 0x3c00;
    }
  const env = new T.DataTexture(pixels, w, h, T.RGBAFormat, T.HalfFloatType);
  env.mapping = T.EquirectangularReflectionMapping;
  env.minFilter = env.magFilter = T.LinearFilter;
  env.needsUpdate = true;
  scene.environment = env;
  scene.environmentIntensity = 0.96;
  scene.add(new T.HemisphereLight(0xfff1e7, 0x3a5779, 0.79));
  for (const [x, y, z, color, power] of [
    [-5, 10, -4, 0xffebd8, 2.12],
    [7, 6, 2, 0x8ac4ff, 1.21],
    [0, 2, 8, 0xffbf7e, 0.61],
  ]) {
    const lamp = new T.DirectionalLight(color, power);
    lamp.position.set(x, y, z);
    if (x === -5) {
      lamp.castShadow = true;
      lamp.shadow.mapSize.set(1536, 1536);
      lamp.shadow.radius = 2;
      Object.assign(lamp.shadow.camera, { left: -10, right: 10, top: 10, bottom: -10, far: 38 });
      lamp.shadow.camera.updateProjectionMatrix();
      lamp.shadow.normalBias = 0.01;
      lamp.shadow.bias = -0.00017;
    }
    scene.add(lamp);
  }
}

// World-registered artwork, AO, satin scuffing and a view-dependent clear coat.
// Red is footprint occlusion, green is coating wear, blue is fine paper grain.
export function screenPrint(deck, relief, ballPosition, competition) {
  const m = new T.MeshPhysicalMaterial({
    map: deck,
    roughness: 0.43,
    metalness: 0.045,
    clearcoat: 0.29,
    clearcoatRoughness: 0.32,
  });
  m.name = 'lacquered-silkscreen';
  m.onBeforeCompile = (shader) => {
    shader.uniforms.uRelief = { value: relief };
    shader.uniforms.uCompetition = competition;
    shader.uniforms.uSteelBall = { value: ballPosition };
    shader.fragmentShader =
      'uniform sampler2D uRelief; uniform vec3 uSteelBall; uniform float uCompetition;\n' +
      shader.fragmentShader
        .replace(
          '#include <map_fragment>',
          `#include <map_fragment>
        vec3 finish=texture2D(uRelief,vMapUv).rgb;
        diffuseColor.rgb *= (.22+.78*finish.r)*(1. + .21*(finish.b-.5));
        // Roll off the brightest parts of the print without losing the dark
        // lane boundaries or replacing the original texture.
        float inkLuma=dot(diffuseColor.rgb,vec3(.2126,.7152,.0722));
        vec3 quietInk=mix(diffuseColor.rgb,vec3(inkLuma),.23)*(.79/(1.+1.33*inkLuma));
        diffuseColor.rgb=mix(diffuseColor.rgb,quietInk,uCompetition);`,
        )
        .replace(
          '#include <roughnessmap_fragment>',
          `#include <roughnessmap_fragment>
        roughnessFactor=mix(clamp(.16+.42*finish.g,.20,.58),.67,uCompetition*.72);`,
        )
        .replace(
          '#include <opaque_fragment>',
          `
        // Short, foreshortened reflection of the actual moving ball, on the
        // varnish only. Hide it on elevated routes and under the table.
        vec3 worldEye=inverseTransformDirection(normalize(vViewPosition),viewMatrix);
        vec2 deckXY=vec2((vMapUv.x-.5)*16.,15.-vMapUv.y*29.);
        vec2 diff=deckXY-uSteelBall.xz - worldEye.xz*.29/max(.25,worldEye.y);
        float rr=length(diff*vec2(1.,.82));
        float contact=(1.-smoothstep(.15,.46,rr))*(1.-smoothstep(.08,.4,abs(uSteelBall.y-.3)));
        outgoingLight=mix(outgoingLight,vec3(.11,.15,.20)+.055*sin(diff.y*23.),contact*mix(.48,.13,uCompetition));
        outgoingLight -= totalSpecular*(uCompetition*.48);
        outgoingLight = max(outgoingLight,vec3(0.))*(.69+.31*finish.r);
        #include <opaque_fragment>`,
        );
  };
  return m;
}

// Thin dyed polycarbonate, a single front reflection pass rather than a
// second render of the whole cabinet. Preserve the actual DAT incline mesh.
export function acrylic(name, color, opacity) {
  const m = new T.MeshPhysicalMaterial({
    color,
    metalness: 0.08,
    roughness: 0.17,
    clearcoat: 1,
    clearcoatRoughness: 0.105,
    side: T.DoubleSide,
    transparent: true,
    opacity,
    depthWrite: false,
    forceSinglePass: true,
  });
  m.name = name;
  m.userData.restOpacity = opacity;
  m.envMapIntensity = 1.4;
  m.onBeforeCompile = (shader) => {
    shader.fragmentShader = shader.fragmentShader.replace(
      '#include <opaque_fragment>',
      `
      float facing=clamp(abs(dot(normal,normalize(vViewPosition))),0.,1.);
      float glaze=pow(1.-facing,3.);
      vec3 ray=(vec4(reflect(-normalize(vViewPosition),normal),0.)*viewMatrix).xyz;
      float reflection=1.-smoothstep(.0,.092,abs(ray.x+.32*ray.z+.26));
      outgoingLight += vec3(.20,.24,.6)*(glaze+.28*reflection);
      diffuseColor.a=clamp(opacity*(1.+.44*glaze+.17*reflection),.0,.95);
      #include <opaque_fragment>`,
    );
  };
  return m;
}

export function pinball(deck, point, competition) {
  const m = steel(0xf1f6ff, 0.99, 0.087);
  m.name = 'polished-steel';
  m.envMapIntensity = 1.51;
  m.onBeforeCompile = (shader) => {
    shader.uniforms.uDeck = { value: deck };
    shader.uniforms.uBall = { value: point };
    shader.uniforms.uCompetition = competition;
    shader.fragmentShader =
      'uniform sampler2D uDeck; uniform vec3 uBall; uniform float uCompetition;\n' +
      shader.fragmentShader.replace(
        '#include <opaque_fragment>',
        `
      vec3 eye=normalize(vViewPosition);
      vec3 ray=(vec4(reflect(-eye,normal),0.)*viewMatrix).xyz;
      vec2 hit=uBall.xz+ray.xz*min(6.,max(.29,uBall.y)/max(.016,-ray.y));
      vec2 uv=vec2(.5+hit.x/16.,(15.-hit.y)/29.);
      vec3 below=texture2D(uDeck,clamp(uv,.008,.992)).rgb;
      vec3 tint=mix(vec3(.072,.10,.15),vec3(.14,.14,.39),step(.77,uBall.y));
      outgoingLight=mix(outgoingLight*1.26,tint+below*1.37,smoothstep(.001,.31,-ray.y)*.79);
      outgoingLight+=vec3(.80,.94,1.02)*pow(1.-clamp(abs(dot(eye,normal)),0.,1.),2.76);
      // The two narrow ceiling reflections form a distinctive silver crescent
      // at normal play size without a screen-space halo or fake trail.
      float broad=smoothstep(.54,.77,ray.y)*(1.-smoothstep(.52,.82,abs(ray.x+.18)));
      outgoingLight+=vec3(1.2,1.38,1.53)*broad;
      outgoingLight+=vec3(2.6,2.7,2.82)*(1.-smoothstep(.022,.086,abs(ray.x+.42)))*smoothstep(-.21,.23,ray.y);
      // The steel remains at its physical radius. A restrained, near-neutral
      // inner rim gives the same silhouette on a bright exhaust or dark rubber.
      float facing=saturate(dot(eye,normal));
      float rim=1.-smoothstep(.20,.52,facing);
      float steelLuma=dot(outgoingLight,vec3(.2126,.7152,.0722));
      vec3 silver=vec3(.88,.95,1.03)*(.17+.83*clamp(steelLuma,0.,1.9)+.94*rim);
      outgoingLight=mix(outgoingLight,silver,uCompetition);
      #include <opaque_fragment>`,
      );
  };
  return m;
}

// The radial foil under each pop cap is a real texture on a convex lens.
// It stays registered to the cap as the internal coil compresses.
export function popFoil(ruby) {
  const c = document.createElement('canvas');
  c.width = c.height = 384;
  const g = c.getContext('2d');
  g.translate(192, 192);
  const radial = g.createRadialGradient(0, 0, 24, 0, 0, 190);
  const ink = ruby
    ? ['#ffd171', '#fe4d22', '#de2411', '#721022', '#ff5b28']
    : ['#d0fbff', '#4988fd', '#3349cf', '#1a1563', '#6cbaff'];
  ink.forEach((s, i) => radial.addColorStop([0, 0.24, 0.54, 0.83, 1][i], s));
  g.fillStyle = radial;
  g.fillRect(-192, -192, 384, 384);
  for (let i = 0; i < 24; i++) {
    g.rotate(TAU / 24);
    g.fillStyle = i % 3 === 0 ? '#fff1cd' : i % 3 === 1 ? '#3b16254a' : '#fcf6e435';
    g.beginPath();
    g.moveTo(72, 0);
    g.lineTo(157, -19);
    g.lineTo(173, -2);
    g.lineTo(136, 11);
    g.lineTo(76, 6);
    g.closePath();
    g.fill();
  }
  for (const [r, col, w] of [
    [60, '#38162b', 9],
    [71, '#ffdd9a', 4],
    [143, '#fdefb5', 3],
    [169, '#251d45', 5],
    [181, '#ffc475', 4],
  ]) {
    g.lineWidth = w;
    g.strokeStyle = col;
    g.beginPath();
    g.arc(0, 0, r, 0, TAU);
    g.stroke();
  }
  return texture(c);
}

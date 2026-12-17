"""Test the 3D finishes and capture details at reproducible camera positions.

A real WASM ready frame seeds the fixtures. Only the renderer receives staged
positions and contacts; no game memory is modified.
"""

import os
import sys
from pathlib import Path

from playwright.sync_api import sync_playwright

sys.stdout.reconfigure(encoding="utf8")
root = Path(__file__).resolve().parents[1]
out = root / "artifacts"
out.mkdir(exist_ok=True)
base = os.environ.get("FLIGHT_URL", "http://127.0.0.1:5173")
errors = []


def observe(route):
    response = route.fetch()
    token = "bindControls(camera);"
    source = response.text()
    assert source.count(token) == 1
    hook = "window.studioTest={scene,table,renderer,cam,update,camera,T,data};"
    route.fulfill(response=response, body=source.replace(token, token + hook))


with sync_playwright() as pw:
    browser = pw.chromium.launch()
    pg = browser.new_page(
        viewport={"width": 1616, "height": 1000}, device_scale_factor=1
    )
    pg.on("pageerror", lambda e: errors.append(str(e)))
    pg.on(
        "console", lambda m: errors.append(m.text[:1200]) if m.type == "error" else None
    )
    pg.route("**/src/rog-table.js", observe)
    pg.goto(base)
    pg.wait_for_function(
        '!!window.cadetFrame||!!document.querySelector("[data-failed]")', timeout=40000
    )
    assert not errors, errors
    pg.evaluate("""()=>{
      const real=window.cadetFrame;
      window.cadetFrame=s=>{
        real(s);
        if(s.status!=='ready' || s.ball.y<11.6)return;
        window.cadetFrame=()=>{};
        window.seed=structuredClone(s);
        const {scene,table,cam,update,camera,T}=studioTest;
        window.named=name=>scene.getObjectByName(name);
        window.stageFrame=(changes={},t=1,dt=1/60,render=true)=>{
          const shot={...structuredClone(seed),...changes};
          shot.ball={...seed.ball,...changes.ball};shot.events=changes.events||[];
          update(shot,dt,t);camera.animate(t,dt,shot);
          if(render)camera.draw();
        };
        window.detail=(x,z,h,offset,fov)=>{
          const focus=table.localToWorld(new T.Vector3(x,h,z));
          cam.position.copy(focus).add(new T.Vector3(...offset));
          cam.fov=fov;cam.lookAt(focus);cam.updateProjectionMatrix();cam.updateMatrixWorld();
          camera.draw();
        };
        stageFrame();
      };
    }""")
    pg.wait_for_function(
        '!!window.seed||!!document.querySelector("[data-failed]")', timeout=60000
    )
    assert not errors, errors
    assert not pg.locator("[data-failed]").count()

    def shot(name, close=False):
        opts = (
            {"clip": {"x": 260, "y": 100, "width": 1096, "height": 800}}
            if close
            else {}
        )
        pg.screenshot(path=out / f"study-{name}.png", **opts)
        info = pg.evaluate("""()=>{
          const {render,memory}=studioTest.renderer.info;
          return [render.calls,render.triangles,memory.textures];
        }""")
        print(name, info, flush=True)
        assert not errors, errors

    shot("table")
    pg.evaluate("()=>{studioTest.camera.cycle();stageFrame()}")
    shot("low")
    pg.evaluate("""()=>{
      studioTest.camera.cycle();stageFrame();
      const matrix=named('cabinet-dot-matrix');
      const uploaded=matrix.material.map.version;
      stageFrame({score:321000,ballNo:2},1,.02,false);
      if(matrix.userData.score!==321000||matrix.material.map.version!==uploaded+1)throw Error('backbox score');
      stageFrame({score:321000,ballNo:2},1,.02,false);
      if(matrix.material.map.version!==uploaded+1)throw Error('unchanged backbox was uploaded');
      stageFrame();
    }""")
    shot("cabinet")
    pg.mouse.move(858, 416)
    pg.mouse.down()
    pg.mouse.move(748, 416, steps=3)
    pg.mouse.up()
    shot("side")
    # Finish studies use the unmuted material pass, independent of the focus view.
    pg.evaluate(
        "()=>{studioTest.camera.cycle();studioTest.camera.cycle();stageFrame()}"
    )
    pg.add_style_tag(content="#game>:not(#field){visibility:hidden}")
    pg.evaluate("""async()=>{
      const {rampHeight}=await import('/src/flight-space.js');
      const {data,table,T}=studioTest;
      const x=3.31,y=-.32,mesh=named('ramp-surface');
      const h=rampHeight(data.ramps.find(o=>o.name==='ramp').triangles,x,y);
      if(h===null)throw Error('fixture is outside the actual ramp');
      const ray=new T.Raycaster(table.localToWorld(new T.Vector3(-x,3,y)),new T.Vector3(0,-1,0));
      const intersection=ray.intersectObject(mesh)[0];
      if(!intersection||Math.abs(table.worldToLocal(intersection.point).y-h)>1e-5)throw Error('visual incline height');
      const finish=mesh.material,rest=finish.opacity;
      detail(-3.5,.15,.42,[2.1,4.2,4.2],36);
      stageFrame({ball:{x,y,height:data.radius,field:1}},1,.02,false);
      if(!finish.transparent||finish.opacity>=rest*.38)throw Error('lower ball masked by ramp');
      stageFrame({ball:{x,y,height:h+data.radius,field:2}});
      const ball=named('flight-ball');
      if(finish.opacity!==rest||Math.abs(ball.position.y-data.radius-h)>1e-6)throw Error('upper ball height');
    }""")
    shot("bridge", True)
    pg.evaluate("""()=>{
      detail(.15,-5.86,.3,[1.5,3.32,4.85],33);
      stageFrame({status:'live',ball:{x:-.66,y:-5.91,field:1},bumpers:Array(7).fill(0)});
      window.contact={status:'live',ball:{x:-.66,y:-5.91,field:1},bumpers:[0,13,0,0,0,0,0],events:['bumper']};
      window.popRest=named('a_bump2-lens').material.emissiveIntensity;
    }""")
    shot("caps", True)
    pg.evaluate("""()=>{
      stageFrame(contact,2);
      const pop=named('a_bump2'),lens=named('a_bump2-lens'),p=named('contact-light-0');
      if(pop.position.y>-.09||lens.material.emissiveIntensity<=popRest*2||p.intensity<.5)throw Error('first contact');
      if(!p.isPointLight||Math.abs(p.position.x-pop.position.x)>.001||Math.abs(p.position.z-pop.position.z)>.001)
        throw Error('contact light is not local to the bumper');
    }""")
    shot("hit", True)
    pg.evaluate("""()=>{
      const lamp=named('contact-light-0');
      // Even repeated bridge frames with the switch latched must not extend the flash.
      for(let i=0;i<18;i++)stageFrame(contact,2+i*.025,.025,false);
      if(lamp.intensity!==0)throw Error('contact light did not decay');
      for(let i=0;i<18;i++)stageFrame({status:'live',bumpers:Array(7).fill(0)},3+i*.025,.025,false);
      if(Math.abs(named('a_bump2').position.y)>.001||Math.abs(named('a_bump2-lens').material.emissiveIntensity-popRest)>.001)
        throw Error('bumper did not return to rest');
    }""")
    pg.emulate_media(reduced_motion="reduce")
    pg.evaluate("""()=>{
      stageFrame(contact,4,.02,false);
      if(named('contact-light-0').intensity||named('contact-light-1').intensity||
         named('a_bump2-lens').material.emissiveIntensity!==popRest||named('a_bump2').position.y>-.09)
        throw Error('reduced-motion override');
      const target=named('targets-target-enamel');
      if(!target.isInstancedMesh||target.count!==22)throw Error('target instances');
    }""")
    pg.emulate_media(reduced_motion="no-preference")
    pg.evaluate("""()=>{
      detail(0,9.96,.05,[.4,5.4,4.24],44);
      stageFrame({ball:{x:-1.88,y:11.94}},5);
    }""")
    shot("apron", True)
    assert not errors, errors
    browser.close()

print(
    "Passed: visual ramp height/fade, contact travel and decay, reduced motion, instanced targets, live backbox."
)

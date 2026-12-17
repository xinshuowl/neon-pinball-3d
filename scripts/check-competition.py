"""Capture and verify the competitive view with renderer-only game states.

Run --baseline on the previous build to make matching before shots. A genuine
WASM ready frame seeds all captures; no code writes to the engine's memory.
"""

import argparse
import os
from pathlib import Path

from playwright.sync_api import sync_playwright

parser = argparse.ArgumentParser(description=__doc__)
parser.add_argument("--baseline", action="store_true")
baseline = parser.parse_args().baseline
base = os.environ.get("FLIGHT_URL", "http://127.0.0.1:5173")
out = Path(__file__).resolve().parents[1] / "artifacts"
out.mkdir(exist_ok=True)
errors = []


def observe(route):
    response = route.fetch()
    source = response.text()
    token = "bindControls(camera);"
    assert source.count(token) == 1
    route.fulfill(
        response=response,
        body=source.replace(
            token,
            token + "window.focusTest={scene,table,cam,renderer,data,camera,hud};",
        ),
    )


def assert_clean(pg):
    assert not errors, errors
    assert not pg.locator("[data-failed]").count()


with sync_playwright() as pw:
    browser = pw.chromium.launch()
    page = browser.new_page(
        viewport={"width": 1366, "height": 820}, device_scale_factor=1, has_touch=True
    )
    page.on("pageerror", lambda e: errors.append(str(e)))
    page.on(
        "console", lambda m: errors.append(m.text[:1200]) if m.type == "error" else None
    )
    page.route("**/src/rog-table.js", observe)
    page.goto(base)
    page.wait_for_function(
        '!!window.cadetFrame||!!document.querySelector("[data-failed]")', timeout=45000
    )
    assert_clean(page)
    page.evaluate("""()=>{
      const present=window.cadetFrame;
      window.cadetFrame=s=>{
        present(s);
        if(s.status!=='ready'||s.ball.y<11.6)return;
        window.cadetFrame=()=>{};
        const seed=structuredClone(s);
        const {scene,data}=focusTest;
        window.named=name=>scene.getObjectByName(name);
        window.fixture=(s={})=>{
          const state={
            ...seed,status:'live',mode:1,selected:0,fuel:11,fuelRunning:true,
            fuelLights:Array(6).fill(true),tilt:false,
            mission:'Hit Mission Targets To Select Mission',info:'',events:[],
            targets:Array(22).fill(true),on:new Uint8Array(323),flashing:new Uint8Array(323),
            ...s,ball:{...seed.ball,visible:true,field:1,height:data.radius,x:2.75,y:3.27,speed:19,...s.ball},
          };
          focusTest.hud(state,performance.now());
          present(state);
          return state;
        };
        fixture();
        window.testReady=true;
      };
    }""")
    page.wait_for_function(
        '!!window.testReady||!!document.querySelector("[data-failed]")', timeout=60000
    )
    assert_clean(page)

    def screenshot(suffix, state=None):
        prefix = "competition-before" if baseline else "competition"
        page.evaluate("""async state=>{
          await new Promise(r=>requestAnimationFrame(()=>requestAnimationFrame(r)));
          fixture(state);
        }""", state or {})
        page.screenshot(path=out / f"{prefix}-{suffix}.png")
        assert_clean(page)

    screenshot("desktop")
    page.set_viewport_size({"width": 390, "height": 844})
    screenshot("mobile")
    if not baseline:
        page.evaluate("""async()=>{
          const check=(v,label)=>{if(!v)throw Error(label);};
          const {data,cam,renderer,table}=focusTest;
          const {rampHeight,lampPoints}=await import('/src/flight-space.js');
          const outline=named('competition-ball-edge');
          const ball=named('flight-ball'),cues=named('competition-cues');
          const floor=named('bridge-floor').material;
          const pins=named('objective-pins'),arrows=named('objective-chevrons');
          check(outline.visible&&outline.parent===ball&&ball.position.x===-2.75&&ball.position.z===3.27,'ball alignment');
          check(ball.position.y===data.radius&&outline.material.depthTest,'real height and depth');
          check(cues.visible&&pins.count===3&&arrows.count===0,'three target pins');
          const css=renderer.domElement.getBoundingClientRect();
          const pos=ball.getWorldPosition(ball.position.clone()).project(cam);
          const x=css.left+(pos.x+1)*css.width/2,y=css.top+(1-pos.y)*css.height/2;
          check(y>document.querySelector('#telemetry').getBoundingClientRect().bottom&&
             y<document.querySelector('#pad').getBoundingClientRect().top&&x>0&&x<innerWidth,'mobile screen bounds');
          const lamps=named('lamp-lenses');
          const lamp=lampPoints(data).find(p=>p.id===101);
          const transforms=lamps.instanceMatrix.array;
          const slot=Array.from({length:lamps.count},(_,i)=>i).find(i=>
            Math.abs(transforms[16*i+12]+lamp.x)<1e-4&&Math.abs(transforms[16*i+14]-lamp.y)<1e-4);
          check(slot!==undefined,'locate target insert');
          const selecting=lamps.instanceColor.getX(slot);
          const dropped=Array(22).fill(true);dropped[12]=false;
          fixture({targets:dropped});check(pins.count===2,'dropped target does not get a pin');
          const down=lamps.instanceColor.getX(slot);
          check(down<selecting*.25,`dropped target guidance: ${selecting} -> ${down} (slot ${slot})`);
          fixture({selected:3,mission:'Launch Ramp To Accept Launch Training Mission'});
          check(pins.count===0&&arrows.count===3,'acceptance chevrons');
          fixture({fuel:0,mission:'Re-Fuel Ship'});
          check(pins.count===0&&arrows.count===1,'refuel entrance');
          const flashing=new Uint8Array(323);flashing[307]=flashing[155]=1;
          fixture({mode:4,mission:'Re-Entries Left: 2',flashing});
          check(pins.count===0&&arrows.count===1,'only the requested arrow, not the rank lamp');
          const on=new Uint8Array(323);on[306]=1;
          fixture({mode:4,mission:'Re-Entries Left: 2',flashing,on});
          check(arrows.count===1,'unrelated solid indicator does not become a goal');
          fixture({mode:4,mission:'Re-Entries Left: 2',on});
          check(arrows.count===0&&pins.count===0,'no invented goal when circuit is not flashing');
          fixture({ball:{x:6.91,y:1.2}});
          check(outline.visible&&floor.opacity<.16,'lower ball stays readable');
          const bx=3.31,by=-.32;
          const height=rampHeight(data.ramps.find(o=>o.name==='ramp').triangles,bx,by)+data.radius;
          fixture({ball:{x:bx,y:by,height,field:2}});
          check(outline.visible&&ball.position.y===height&&floor.opacity>.50,'occlusion and actual ramp elevation');
          fixture({ball:{x:-5,y:-4,height:-4.7}});
          check(!outline.visible&&ball.position.y===-4.7&&!cues.visible,'no through-deck indicator');
          for(const status of ['intro','ready','drain','over','transfer']){
            fixture({status,ball:{visible:false}});
            check(!outline.visible&&pins.count===0&&arrows.count===0,'clear cues on '+status);
          }
          fixture({tilt:true});check(pins.count===0&&arrows.count===0,'clear cues on tilt');
          fixture();
          const competitive=floor.opacity;
          focusTest.camera.cycle();
          check(!outline.visible&&!cues.visible&&floor.opacity===floor.userData.restOpacity,'immediate immersive restore');
          focusTest.camera.cycle();
          check(!outline.visible&&!cues.visible,'showcase unaffected');
          focusTest.camera.cycle();
          check(outline.visible&&cues.visible&&pins.count===3&&floor.opacity===competitive,'immediate competitive restore');
        }""")
        screenshot("mobile-accept", {"selected": 3, "mission": "Launch Ramp To Accept Launch Training Mission"})
        screenshot("mobile-refuel", {"fuel": 0, "fuelRunning": False, "fuelLights": [False] * 6, "mission": "Re-Fuel Ship"})
        screenshot("mobile-underpass", {"ball": {"x": 6.91, "y": 1.2}})
        page.emulate_media(reduced_motion="reduce")
        assert page.evaluate("""()=>{
          fixture();return named('competition-ball-edge').visible&&named('objective-pins').count===3;
        }"""), "steady visibility with reduced motion"
        assert_clean(page)
        print(
            "Passed: desktop/mobile bounds, ball depth and elevation, task/refuel cues, clean transitions, two unaffected views."
        )
    browser.close()

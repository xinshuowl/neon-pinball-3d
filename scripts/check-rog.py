"""Real default route + keyboard, camera, touch, audio and presentation checks.

Start server.mjs first. Only observe the Three scene and Web Audio graph. The
last group of checks feeds copies of frames to the renderer only, never WASM.
"""

import os
import sys
from pathlib import Path

from playwright.sync_api import sync_playwright

sys.stdout.reconfigure(encoding="utf8")
url = os.environ.get("FLIGHT_URL", "http://127.0.0.1:5173")
out = Path(__file__).resolve().parents[1] / "artifacts"
out.mkdir(exist_ok=True)
errors = []


def observe(pg):
    def expose(route, token, hook):
        response = route.fetch()
        source = response.text()
        assert source.count(token) == 1, token
        route.fulfill(response=response, body=source.replace(token, token + hook))

    pg.on("pageerror", lambda e: errors.append(str(e)))
    pg.on(
        "console", lambda e: errors.append(e.text[:800]) if e.type == "error" else None
    )
    pg.route(
        "**/src/rog-table.js",
        lambda r: expose(
            r, "bindControls(camera);", "window.inspectTable={cam,table,renderer};"
        ),
    )
    pg.route(
        "**/src/flight-sound.js",
        lambda r: expose(
            r, "master.connect(audio.destination);", "window.mainGain=master;"
        ),
    )
    pg.goto(url)
    pg.wait_for_function(
        '!!window.cadetFrame || !!document.querySelector("[data-failed]")',
        timeout=45000,
    )
    assert not errors, errors
    pg.evaluate("""()=>{
      const render=window.cadetFrame;
      window.series=[];window.mesh=name=>inspectTable.table.getObjectByName(name);
      window.present=render;
      window.cadetFrame=s=>{
        render(s);window.s=s;
        const b=mesh('flight-ball'), meter=document.querySelector('#score');
        if(b.visible!==s.ball.visible || b.position.x!==-s.ball.x || b.position.z!==s.ball.y ||
          b.position.y!==s.ball.height || +meter.dataset.score!==s.score)throw Error('scene diverged from engine');
        series.push([s.status,s.score,s.pull,s.mode,...s.flippers]);
      };
    }""")
    wait(pg, "!!window.s")


def wait(pg, condition):
    pg.wait_for_function(
        "(" + condition + ') || !!document.querySelector("[data-failed]")',
        timeout=60000,
    )
    assert not errors, errors
    assert not pg.locator("[data-failed]").count()


def snap(pg, name):
    print(
        name,
        pg.evaluate("""()=>[document.querySelector('#state').innerText,
      document.querySelector('#instruction').innerText,series.length,series.at(-1)]"""),
        flush=True,
    )
    pg.screenshot(path=out / f"flight-{name}.png")
    assert not errors, errors


def layout(pg, w, h, name):
    pg.set_viewport_size({"width": w, "height": h})
    pg.wait_for_timeout(850)
    snap(pg, name)
    conflicts = pg.evaluate("""()=>{
      const issues=[];
      const areas=['.brand','.tools','#restart','#telemetry','#reward','#statusBar',
        '[data-code=KeyZ]','[data-code=Space]','[data-code=Slash]'];
      const rect=sel=>document.querySelector(sel).getBoundingClientRect();
      for(const [i,sel] of areas.entries()){
        const box=rect(sel);
        if(!box.width||!box.height)continue;
        if(box.left<0||box.right>innerWidth+1||box.top<0||box.bottom>innerHeight+1)issues.push(sel+' outside');
        for(const other of areas.slice(0,i)){
          if(other==='#telemetry'&&sel==='#reward')continue;
          const b=rect(other);
          if(b.width&&b.height&&Math.min(box.right,b.right)>Math.max(box.left,b.left)+1 &&
              Math.min(box.bottom,b.bottom)>Math.max(box.top,b.top)+1)issues.push(sel+' vs '+other);
        }
      }
      for(const sel of ['#instruction','#missionName','.balls','#score','.career-copy','#reward']){
        const node=document.querySelector(sel);
        if(node.scrollWidth>node.clientWidth+2)issues.push(sel+' overflow');
      }
      const {cam,table}=inspectTable, canvas=rect('#stage');
      for(const x of [-8,8])for(const y of [0,.6])for(const z of [-14,15]){
        const v=table.localToWorld(table.position.clone().set(x,y,z)).project(cam);
        const u=canvas.left+(v.x+1)*canvas.width/2,t=canvas.top+(1-v.y)*canvas.height/2;
        const hud=rect('#telemetry');
        if(Math.abs(v.x)>1.001||Math.abs(v.y)>1.001)issues.push('cropped playfield');
        if(u>hud.left&&u<hud.right&&t>hud.top&&t<hud.bottom)issues.push('covered playfield');
      }
      return [...new Set(issues)];
    }""")
    assert not conflicts, (name, conflicts)


def presentation_checks(pg):
    # Deterministic renderer fixtures for situations that a short game may miss.
    pg.evaluate("""()=>{
      const base=structuredClone(window.s);
      window.cadetFrame=()=>{};
      const ball={...base.ball,visible:true,field:1,x:6.91,y:1.2,height:.3};
      const frame={...base,ball,mode:3,status:'live',mission:'Launches Left: 2',info:'',
        score:75400,rank:1,progress:12,selected:0,fuel:0,fuelRunning:true,gravityWell:true};
      const read=id=>document.getElementById(id).textContent;
      const assert=(value,label)=>{if(!value)throw Error(label)};
      let floor;inspectTable.table.traverse(o=>{if(o.material?.name==='bridge-floor')floor=o.material});
      const tinted=floor.opacity;assert(tinted>.5 && tinted<.85 && floor.transparent,'tinted bridge');
      present({...frame});
      assert(floor.opacity<.5 && mesh('flight-ball').position.y===.3,'lower track');
      assert(mesh('gravity-well').visible && read('fuelValue')==='8%','gravity well and fuel timer');
      assert(read('instruction').includes('2') && read('rankValue')==='12 / 18','HUD values');
      present({...frame,ball:{...ball,x:2.1,y:4.2}});
      assert(floor.opacity===tinted,'uncovered lanes must not fade the bridge');
      present({...frame,ball:{...ball,field:4,height:1.365}});
      assert(floor.opacity===tinted && mesh('flight-ball').position.y===1.365 && read('state')==='高架航道','upper track');
      present({...frame,ball:{...ball,x:-5,y:-4,height:-4.7}});
      assert(read('state')==='地下通道' && mesh('flight-ball').position.y===-4.7,'subsurface');
      const done={...frame,rank:2,progress:18,mode:1,score:475400,mission:'Promotion to Ensign'};
      present(done);
      assert(done.events.includes('complete') && done.events.includes('promotion'),'events');
      assert(read('reward')==='晋升 · 少尉'&&read('rank')==='少尉','promotion display');
      const unknown='Continue to the far side and use the lit return lane after the final pass';
      present({...done,mission:unknown});
      assert(read('instruction')===unknown,'uncropped message');
      present({...done,status:'over',mode:32,ball:{...ball,visible:false}});
      assert(!mesh('flight-ball').visible && read('missionName')==='本局结束' && !read('reward'),'clear stale status');
    }""")
    assert not errors, errors


def touch_controls(pg):
    session = pg.context.new_cdp_session(pg)

    def finger(code, i):
        rect = pg.locator(f'[data-code="{code}"]').bounding_box()
        return {
            "x": rect["x"] + rect["width"] / 2,
            "y": rect["y"] + rect["height"] / 2,
            "id": i,
        }

    def touch(event, *points):
        session.send(
            "Input.dispatchTouchEvent",
            {"type": "touch" + event, "touchPoints": list(points)},
        )

    left, right, shoot = finger("KeyZ", 1), finger("Slash", 2), finger("Space", 3)
    touch("Start", shoot)
    wait(pg, "s.pull>=.46")
    touch("End")
    wait(pg, 's.status==="live"')
    touch("Start", left)
    touch("Start", left, right)
    wait(pg, "s.flippers.every(x=>x>.96)")
    snap(pg, "dual-touch")
    # Chromium expects the finger being lifted, not the one remaining.
    touch("End", left)
    wait(pg, "s.flippers[0]===0&&s.flippers[1]>.96")
    touch("End")
    wait(pg, "s.flippers.every(x=>x===0)")
    assert not pg.locator("#pad .active").count()


with sync_playwright() as p:
    browser = p.chromium.launch()
    pg = browser.new_page(viewport={"width": 1366, "height": 820})
    observe(pg)
    snap(pg, "initial")
    wait(pg, 's.status==="ready"&&s.ball.y>11.6')
    snap(pg, "desktop")
    spring, rod, angle = pg.evaluate(
        "[mesh('spring').scale.z,mesh('plunger').position.z,mesh('a_flip1').rotation.y]"
    )
    pg.locator("#stage").click()
    pg.keyboard.down("Space")
    wait(pg, "s.pull>=.44")
    snap(pg, "charged")
    assert pg.evaluate(
        "([a,b])=>mesh('spring').scale.z<a-.4&&mesh('plunger').position.z>b+.4",
        [spring, rod],
    )
    pg.keyboard.up("Space")
    wait(pg, 's.status==="live"')
    pg.keyboard.down("z")
    wait(pg, "s.flippers[0]>.9")
    snap(pg, "left")
    assert pg.evaluate("a=>Math.abs(a-mesh('a_flip1').rotation.y)>1", angle)
    pg.keyboard.up("z")
    pg.keyboard.down("/")
    wait(pg, "s.flippers[1]>.9")
    snap(pg, "right")
    pg.keyboard.up("/")
    wait(pg, "s.mode===1")
    snap(pg, "mission")
    assert pg.locator("#instruction").inner_text() == "击中左侧金色任务靶，选择任务"
    assert pg.evaluate("mainGain.context.state==='running'&&mainGain.gain.value>.6")
    pg.keyboard.press("m")
    wait(pg, "mainGain.gain.value<.001 && localStorage.getItem('orbit-sound')==='off'")
    storage = pg.context.storage_state()
    pg.locator("#sound").click()
    wait(pg, "mainGain.gain.value>.6 && localStorage.getItem('orbit-sound')==='on'")
    pg.keyboard.press("c")
    wait(pg, "document.querySelector('#game').dataset.view==='1'")
    snap(pg, "immersive")
    pg.locator("#view").click()
    pg.wait_for_timeout(550)
    snap(pg, "showcase")
    pos = pg.evaluate("inspectTable.cam.position.x")
    pg.mouse.move(658, 370)
    pg.mouse.down()
    pg.mouse.move(836, 370, steps=4)
    pg.mouse.up()
    assert abs(pg.evaluate("inspectTable.cam.position.x") - pos) > 2
    pg.locator("#view").click()
    wait(pg, "s.score>0")
    pg.keyboard.press("F2")
    wait(pg, 's.score===0 && s.status==="ready" && s.ballNo===1')
    assert pg.locator("#score").get_attribute("data-score") == "0"
    for size in [
        (1024, 768, "tablet"),
        (960, 640, "small"),
        (800, 800, "square"),
        (500, 500, "compact"),
        (320, 640, "narrow"),
    ]:
        layout(pg, *size)
    pg.locator('[data-code="KeyZ"]').focus()
    pg.keyboard.down("Enter")
    wait(pg, "s.flippers[0]>.9")
    pg.keyboard.up("Enter")
    wait(pg, "s.flippers[0]===0")
    presentation_checks(pg)
    pg.locator('a[href="cadet-2d.html"]').click()
    pg.frame_locator("iframe").locator("#quality:enabled").wait_for(state="attached")
    pg.close()
    assert not errors, errors
    mobile = browser.new_page(
        viewport={"width": 390, "height": 844}, has_touch=True, storage_state=storage
    )
    observe(mobile)
    wait(mobile, 's.status==="ready"&&s.ball.y>11.6')
    assert mobile.locator("#sound").get_attribute(
        "aria-pressed"
    ) == "true" and mobile.evaluate("mainGain.gain.value===0")
    touch_controls(mobile)
    wait(mobile, "s.mode===1")
    layout(mobile, 390, 844, "mobile")
    layout(mobile, 844, 390, "landscape")
    layout(mobile, 568, 320, "landscape-small")
    mobile.locator("#restart").tap()
    wait(mobile, 's.status==="ready" && s.score===0 && s.ballNo===1')
    assert not errors, errors
    browser.close()
    print(
        "Passed: 3D ball/actuators, mission HUD, three cameras, F2 and restart, audio, multi-touch, layouts, presentation fixtures, 2D fallback."
    )

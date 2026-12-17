"""Exercise the unchanged WASM rules without waiting on software WebGL draws.

Use only normal plunger/flipper input. Optional long stress mode logs routes and
mechanism transitions as they occur; reachable bonuses vary per seeded game.
"""

import argparse
import os
import sys

from playwright.sync_api import sync_playwright

sys.stdout.reconfigure(encoding="utf8")
url = os.environ.get("FLIGHT_URL", "http://127.0.0.1:5173")
parser = argparse.ArgumentParser(description=__doc__)
parser.add_argument("seconds", type=int, default=60, nargs="?")
parser.add_argument(
    "--round",
    action="store_true",
    help="Let 3 balls drain and require a game over followed by an F2 restart.",
)
parser.add_argument(
    "--route",
    action="store_true",
    help="Require a measured ramp ascent, upper playfield and accepted mission (allow several minutes).",
)
args = parser.parse_args()
with sync_playwright() as p:
    browser = p.chromium.launch()
    pg = browser.new_page(viewport={"width": 640, "height": 460})
    errors = []
    pg.on("pageerror", lambda e: errors.append(str(e)))
    pg.on(
        "console",
        lambda e: (
            errors.append(e.text)
            if e.type == "error"
            else print(e.text[:240], flush=True)
            if e.type == "log"
            else None
        ),
    )
    pg.route(
        "**/flight-test-host",
        lambda r: r.fulfill(content_type="text/html", body="<main></main>"),
    )
    pg.goto(url + "/flight-test-host")
    pg.evaluate(
        """async round=>{
      const {eventsBetween}=await import('/src/flight-events.js');
      const {ballPose,rampHeight}=await import('/src/flight-space.js');
      const {guidance}=await import('/src/flight-text.js');
      const layout=await (await fetch('/public/flight-table.json')).json();
      const f=document.createElement('iframe');f.width=600;f.height=440;
      window.cadetError=e=>{throw e};
      const held=new Set(),keys={KeyZ:['z',90],Slash:['/',191],Space:[' ',32],F2:['F2',113]};
      function press(code,down){
        if(down===held.has(code))return;
        if(down)held.add(code);else held.delete(code);
        const [key,keyCode]=keys[code];
        f.contentDocument.querySelector('canvas').dispatchEvent(new f.contentWindow.KeyboardEvent(down?'keydown':'keyup',{key,code,keyCode,which:keyCode,bubbles:true,cancelable:true}));
      }
      window.stats={frames:0,launches:0,highest:0,modes:[],states:[],events:{},fields:[],planes:0,absError:0,goals:[],flipperSamples:0,restarted:false,ballNumbers:[]};
      let prev,aim=.45,wait=0,trigger=11.32,launchWait=0,flipHold=0;
      const add=(list,v)=>{if(!list.includes(v))list.push(v)};
      window.cadetFrame=s=>{
        stats.frames++;
        let b=s.ball;
        if(![b.x,b.y,b.height,s.score,s.pull,s.rank,s.progress,s.fuel].every(Number.isFinite)||s.rank<0||s.rank>9||s.progress>18||s.fuel>11||s.fuel<0||s.pull>1||s.pull<0||s.targets.length!==22)throw Error('invalid telemetry');
        if(!s.flippers.every(x=>0<=x && x<=1) || s.kickers.length!==2 || s.ballNo<1 || s.ballNo>3)throw Error('invalid mechanisms');
        if(s.flippers.some(x=>Math.abs(x*7-Math.round(x*7))>.0001))stats.flipperSamples++;
        if(stats.states.includes('over') && s.status==='ready' && s.ballNo===1 && s.score===0)stats.restarted=true;
        add(stats.ballNumbers,s.ballNo);
        if(b.visible){
          add(stats.fields,b.field);
          const visual=ballPose(b,.3);
          if(visual.x!==-b.x || visual.y!==b.height||visual.z!==b.y)throw Error('ball axis mismatch');
          if(b.field===2){
            const height=rampHeight(layout.ramps[0].triangles,b.x,b.y);
            if(height!=null){stats.planes++;stats.absError=Math.max(stats.absError,Math.abs(height+.3-b.height));}
          }
        }
        stats.highest=Math.max(stats.highest,s.score);
        add(stats.modes,s.mode);add(stats.states,s.status);
        const events=eventsBetween(prev,s);
        for(const e of events){stats.events[e]=(stats.events[e]||0)+1;}
        if(events.includes('select')||events.includes('accept'))add(stats.goals,guidance(s).join(' / '));
        if(events.includes('launch')){stats.launches++;aim=.4+stats.launches%7*.083;}
        if(s.status==='over'){wait++;if(wait===10)press('F2',true);if(wait>11)press('F2',false);}
        else {wait=0;press('F2',false);}
        if(s.status==='ready' && b.y>11.63 && b.speed<.6 && !launchWait){
          if(s.pull>=aim){press('Space',false);launchWait=18;}else press('Space',true);
        }
        if(launchWait)launchWait--;
        const incoming=s.status==='live'&&Math.abs(b.x)<2.92&&b.y>trigger&&b.y<12.87&&prev&&b.y>prev.ball.y;
        if(!round&&incoming&&!flipHold){press(b.x>0?'KeyZ':'Slash',true);flipHold=5;trigger=11.15+Math.random()*.72;}
        if(flipHold && !--flipHold){press('KeyZ',false);press('Slash',false);}
        if(stats.frames%800===0)console.log(stats.frames,s.status,s.score,JSON.stringify(stats.events),stats.fields.join(','),stats.goals.length);
        prev=s;
      };
      f.src='/classic.html?engine';document.body.append(f);
    }""",
        args.round,
    )
    pg.wait_for_function("stats.frames>=10", timeout=30000)
    if args.round:
        pg.wait_for_function("stats.restarted", timeout=args.seconds * 1000)
    else:
        pg.wait_for_timeout(args.seconds * 1000)
    result = pg.evaluate("stats")
    print(result, flush=True)
    assert not errors, errors
    assert result["launches"] and result["highest"] > 0 and 1 in result["modes"]
    if result["planes"]:
        assert result["absError"] < 0.0001, result["absError"]
    else:
        print("No inclined plane reached in this run; no height comparison made.")
    if not any(2 <= mode <= 31 for mode in result["modes"]):
        assert not result["events"].get("promotion"), (
            "Light show mistaken for rank change"
        )
    if args.round:
        assert result["restarted"] and set(result["ballNumbers"]) == {1, 2, 3}
    if args.route:
        assert (
            result["planes"]
            and 4 in result["fields"]
            and result["events"].get("accept")
        )
    browser.close()

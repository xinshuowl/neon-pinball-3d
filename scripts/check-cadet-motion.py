"""Run against the local dev server. Verify reported poses, not just page load."""
import os
from playwright.sync_api import sync_playwright
url = os.environ.get('FLIGHT_URL','http://127.0.0.1:5173')
with sync_playwright() as p:
 b=p.chromium.launch();pg=b.new_page(viewport={'width':1280,'height':820});errors=[];pg.on('pageerror',lambda e:errors.append(str(e)))
 pg.add_init_script('''const p=WebGLRenderingContext.prototype;for(const [name,key] of [['uniform3fv','ball'],['uniform4fv','flips']]){const raw=p[name];p[name]=function(l,v){if(key==='flips'&&v.length===8 || key==='ball'&&v[2]>0){(window.observed??={})[key]=Array.from(v);}return raw.call(this,l,v)}}''')
 pg.goto(url+'/cadet-2d.html')
 f=pg.frames[-1]
 f.locator('#quality:enabled').wait_for(state='attached')
 f.locator('canvas').click()
 pg.wait_for_timeout(1500)
 pg.keyboard.press('F2')
 f.wait_for_function('window.observed?.ball?.[1]>370')
 pg.wait_for_timeout(400)
 pg.keyboard.down('Space')
 pg.wait_for_timeout(850)
 pg.keyboard.up('Space')
 f.wait_for_function('window.observed.ball[1]<200')
 pg.keyboard.down('z')
 f.wait_for_function('window.observed.flips[3]<370')
 pg.keyboard.up('z')
 f.wait_for_function('window.observed.flips[3]>400')
 pg.keyboard.down('/')
 f.wait_for_function('window.observed.flips[7]<370')
 pg.keyboard.up('/')
 pg.screenshot(path='artifacts/classic-cadet-revision.png')
 assert not errors,errors
 print('Passed: deployment, launch, live ball tracking, both flipper poses and WebGL startup.')
 b.close()

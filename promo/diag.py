from record import boot_server
from playwright.sync_api import sync_playwright
s,u=boot_server()
try:
 with sync_playwright() as p:
  b=p.chromium.launch(channel='chromium',headless=True,args=['--enable-gpu','--use-angle=d3d11','--disable-renderer-backgrounding','--disable-background-timer-throttling','--autoplay-policy=no-user-gesture-required']);pg=b.new_page(viewport={'width':1280,'height':800});pg.add_init_script('window.__manualCapture=true;window.__skipRender=false;window.__captureNow=10000;window.__captureErrors=[]');
  pg.on('console',lambda m:print('CONSOLE',m.type,m.text[:150],flush=True));pg.on('pageerror',lambda e:print('PAGE ERROR',e,flush=True));pg.on('requestfailed',lambda r:print('FAILED',r.url[:120],flush=True));pg.on('response',lambda r:print('HTTP ERR',r.status,r.url[:150],flush=True)if r.status>=400 else None)
  pg.goto(u+'/',wait_until='domcontentloaded');pg.wait_for_timeout(12000);print('STATE',pg.evaluate('''()=>({url:location.href,loaded:document.readyState,state:document.querySelector('#state')?.textContent,frames:Array.from(document.querySelectorAll('iframe')).map(f=>({src:f.src,ready:f.contentDocument?.readyState,manual:f.contentWindow.__manualCapture,tick:typeof f.contentWindow.__engineTick,err:f.contentWindow.__captureErrors})),orbit:!!window.orbit,errs:window.__captureErrors,logs:document.documentElement.innerHTML.slice(-500)})'''),flush=True);pg.screenshot(path='promo/work/debug.png');b.close()
finally:s.shutdown()


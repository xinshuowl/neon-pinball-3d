from functools import partial
from http.server import SimpleHTTPRequestHandler, ThreadingHTTPServer
from pathlib import Path
from urllib.parse import urlsplit, unquote
import argparse,base64,gzip,json,os,subprocess,threading,time
ROOT=Path(__file__).resolve().parents[1]
WORK=ROOT/'promo/work'
FONT=Path(os.environ.get('WINDIR','C:/Windows'))/'Fonts'
class Handler(SimpleHTTPRequestHandler):
 def log_message(self,*_):pass
 def log_error(self,format,*args):
  if args and isinstance(args[0],(ConnectionError,OSError)):return
  print(format%args,flush=True)
 extensions_map={**SimpleHTTPRequestHandler.extensions_map,'.js':'text/javascript','.mjs':'text/javascript','.wasm':'application/wasm','.webp':'image/webp','.ttf':'font/ttf'}
 def do_GET(self):
  path=unquote(urlsplit(self.path).path)
  if path=='/favicon.ico':return self.output(b'','image/x-icon')
  if path=='/cadet-2d.html':
   s=(ROOT/'cadet-2d.html').read_text(encoding='utf8').replace('<html lang="zh-CN">','<html lang="zh-CN"><head><script>window.__manualCapture=true;window.__captureNow=10000</script></head>',1);return self.output(s.encode(),'text/html; charset=utf-8')
  if path=='/classic.html':
   s=(ROOT/'classic.html').read_text(encoding='utf8').replace('<html lang="zh-CN">','<html lang="zh-CN"><head><script>window.__manualCapture=true;window.__captureNow=10000;Date.now=()=>1797423199000+Math.round(window.__captureNow)</script></head>',1);return self.output(s.encode(),'text/html; charset=utf-8')
  if path.startswith('/__font/'):
   name=path.removeprefix('/__font/')
   if name not in ('NotoSansSC-VF.ttf','bahnschrift.ttf','consola.ttf'):return self.send_error(404)
   return self.output((FONT/name).read_bytes(),'font/ttf')
  if path=='/promo/take.json':
   with gzip.open(WORK/'flight-replay.json.gz','rb') as f:return self.output(f.read(),'application/json')
  if path=='/vendor/cadet/SpaceCadetPinball.js':
   s=(ROOT/path.lstrip('/')).read_text(encoding='utf8')
   pairs=[('function _emscripten_thread_sleep(msecs){var start=','function _emscripten_thread_sleep(msecs){if(window.__manualCapture)return;var start='),('_emscripten_get_now=function(){return performance.now()}','_emscripten_get_now=function(){return window.__captureNow ?? performance.now()}'),('SDL.audio.queueNewAudioData();Browser.mainLoop.scheduler()}','SDL.audio.queueNewAudioData();if(!window.__manualCapture)Browser.mainLoop.scheduler()}'),('else _emscripten_set_main_loop_timing(1,1);Browser.mainLoop.scheduler()','else _emscripten_set_main_loop_timing(1,1);if(window.__manualCapture){window.__engineTick=Browser.mainLoop.runner;window.__engineStep=Browser.mainLoop}else Browser.mainLoop.scheduler()')]
   for old,new in pairs:
    if old not in s:return self.send_error(500,'The safe capture clock was not found in the pinned engine build.')
    s=s.replace(old,new,1)
   return self.output(s.encode(),'text/javascript; charset=utf-8')
  if path=='/src/classic.js':
   s=(ROOT/path.lstrip('/')).read_text(encoding='utf8');old="new URLSearchParams(location.search).has('engine')"
   if old not in s:return self.send_error(500,'The pinned 3D adapter moved; capture stopped safely.')
   return self.output(s.replace(old,"(window.__captureEngine ?? new URLSearchParams(location.search).has('engine'))",1).encode(),'text/javascript; charset=utf-8')
  if path=='/src/main.js':
   s=(ROOT/path.lstrip('/')).read_text(encoding='utf8');s=s.replace('onHit(event) {','onHit(event) {\n    window.neoCaptureEvent?.(event);',1);s=s.replace('  requestAnimationFrame(frame);','  if(!window.__manualCapture) requestAnimationFrame(frame);',1);s=s.replace('  composer.render();','  window.neoCaptureCamera?.(camera, THREE);\n  if(!window.__skipRender) composer.render();',1)
   if '\nrequestAnimationFrame(frame);' not in s:return self.send_error(500,'NEON capture hook not found; nothing was recorded.')
   s=s.replace('\nrequestAnimationFrame(frame);','\nif(window.__manualCapture)window.neo={beginGame,startCharge,releaseCharge,setFlipper,physics,frame,renderer,composer,table,camera,scene,ballMesh,resetTime(t){previous=t;elapsed=0;accumulator=0;}};\nelse requestAnimationFrame(frame);',1)
   return self.output(s.encode(),'text/javascript; charset=utf-8')
  if path=='/src/rog-table.js':
   s=(ROOT/path.lstrip('/')).read_text(encoding='utf8');needle='const controls = bindControls(camera);';framehook='  let last = 0;'
   if needle not in s or framehook not in s:return self.send_error(500,'Realtime camera capture integration point was not found.')
   s=s.replace(needle,needle+'\n  if(window.__manualCapture)window.orbit={T,scene,table,cam,renderer,camera,update,hud,data,stage};',1)
   hook='if(window.__manualCapture)window.orbitCapture=(s,now=performance.now())=>{failed=false;clearTimeout(engineTimeout);hasFrame=true;current=s;hud(s,now);const dt=clamp((now-last)/1000,.001,.1);last=now;update(s,dt,now/1000);camera.animate(now/1000,dt,s);camera.draw()};'
   s=s.replace(framehook,framehook+'\n  '+hook,1);return self.output(s.encode(),'text/javascript; charset=utf-8')
  return super().do_GET()
 def output(self,data,mime):
  self.send_response(200);self.send_header('Content-Type',mime);self.send_header('Content-Length',str(len(data)));self.send_header('Cache-Control','no-store');self.end_headers()
  try:self.wfile.write(data)
  except (ConnectionError,OSError):pass

def boot_server():
 server=ThreadingHTTPServer(('127.0.0.1',0),partial(Handler,directory=str(ROOT)));threading.Thread(target=server.serve_forever,daemon=True).start();return server,'http://127.0.0.1:'+str(server.server_port)
def page_for(browser,url):
 page=browser.new_page(viewport={'width':1920,'height':1080},device_scale_factor=1);page.add_init_script("window.__manualCapture=true;window.__skipRender=false;window.__captureNow=10000;window.__captureErrors=[];addEventListener('error',e=>window.__captureErrors.push(String(e.message)))")
 page.on('pageerror',lambda e:print('Page error:',e,flush=True));page.on('console',lambda e:print(e.type,e.text[:400],flush=True)if e.type=='error'else None);page.goto(url+'/promo/capture.html',wait_until='domcontentloaded');page.wait_for_function('() => !!document.querySelector("#game")?.contentWindow?.orbitCapture',timeout=90000);return page
def export_bank(page):
 sounds=page.evaluate("""async()=>{const{createVoiceBank}=await import('/src/flight-voices.js');const b=createVoiceBank({sampleRate:48000,createBuffer(c,n,r){let a=new Float32Array(n);return{duration:n/r,getChannelData(){return a}}}}),out=[];for(const name of['launch','flip','return','bumper','spot','target','portal','ramp','kick','sling','flag','drain','select','accept','complete','promotion','over'])for(const[i,x]of b.get(name).entries()){if(i===2)break;let f=x.getChannelData(),u=new Int16Array(f.length);for(let j=0;j<f.length;j++)u[j]=Math.round(Math.max(-1,Math.min(1,f[j]))*32767);let bytes=new Uint8Array(u.buffer),chunks=[];for(let j=0;j<bytes.length;j+=32768)chunks.push(String.fromCharCode(...bytes.subarray(j,j+32768)));out.push({name,index:i,samples:f.length,b64:btoa(chunks.join(''))})}return out}""")
 (WORK/'project-fx.json').write_text(json.dumps(sounds,separators=(',',':')),encoding='utf8');print('Original project sound samples exported:',len(sounds),flush=True)
def save_scout(page,count):
 r=page.evaluate("""async n=>(await import('/promo/capture-engine.js')).scout(n)""",count);summary=r['summary'];print('ACTUAL WASM GAMEPLAY:',json.dumps({k:v for k,v in summary.items() if k!='moments'},ensure_ascii=False),flush=True)
 with gzip.open(WORK/'flight-replay.json.gz','wt',encoding='utf8',compresslevel=4)as f:
  f.write('[')
  for i in range(len(r['take'])):
   if i:f.write(',')
   f.write(json.dumps(r['take'][i],ensure_ascii=False,separators=(',',':')))
  f.write(']')
 (WORK/'scout.json').write_text(json.dumps(summary,ensure_ascii=False,indent=2),encoding='utf8')

if __name__=='__main__':
 from playwright.sync_api import sync_playwright
 WORK.mkdir(parents=True,exist_ok=True);a=argparse.ArgumentParser();a.add_argument('--scout',type=int);a.add_argument('--bank',action='store_true');a.add_argument('--probe',action='store_true');a.add_argument('--encode',action='store_true');a.add_argument('--frames',type=int,default=0,help='Render only N frames as a quick compositor preview; omit for the full feature.');a.add_argument('--start-frame',type=int,default=0,help='For a visual preview, begin at this 30 fps timeline frame.');args=a.parse_args();server,url=boot_server()
 try:
  with sync_playwright()as p:
   browser=p.chromium.launch(channel='chromium',headless=True,args=['--enable-gpu','--use-angle=d3d11','--disable-renderer-backgrounding','--disable-background-timer-throttling','--disable-backgrounding-occluded-windows','--autoplay-policy=no-user-gesture-required']);page=page_for(browser,url)
   if args.scout:save_scout(page,args.scout)
   if args.bank:export_bank(page)
   if args.probe:
    page.wait_for_function('() => !!document.querySelector("#game").contentWindow.orbitCapture',timeout=90000)
    page.evaluate("""async()=>{const r=await(await fetch('/promo/take.json')).json(),g=document.querySelector('#game').contentWindow,app=g.orbit,s=r[1400],on=new Uint8Array(323),flashing=new Uint8Array(323);for(const id of s.on)on[id]=1;for(const id of s.flashing)flashing[id]=1;app.__filmMode=0;app.camera.cycle();app.__filmMode=1;app.camera.cycle();app.__filmMode=2;g.orbitCapture({...s,on,flashing},200000)}""")
    page.screenshot(path=str(WORK/'probe-screen.png'));print('True 3D WASM gameplay frame rendered:',page.evaluate('()=>{const g=document.querySelector("#game").contentWindow;return[g.orbit.stage.width,g.orbit.stage.height,g.orbit.renderer.info.render.frame,g.document.querySelector("#state").textContent]}'),flush=True)
   if args.encode:
    from render_cut import run
    if args.frames:os.environ['PROMO_MAX_FRAMES']=str(args.frames)
    if args.start_frame:os.environ['PROMO_START_FRAME']=str(args.start_frame)
    run(page,url)
   browser.close()
 finally:server.shutdown()



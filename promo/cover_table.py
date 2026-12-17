"""Photograph the project playfield without HUD or background for the Bilibili art."""

import base64
import sys
from io import BytesIO

from PIL import Image, ImageDraw
from playwright.sync_api import sync_playwright
from record import WORK, boot_server, page_for

# yaw, elevation, lens roll, dolly: each pose is framed in camera space.
VIEWS = [
    (15, 42, -5, 20),
    (11, 47, -9, 24),
    (3, 45, -20, 24),
    (-13, 42, 3, 21),
    (24, 37, -2, 19),
    (10, 54, -6, 29),
]
INIT = """async () => {
 const game=document.querySelector('#game').contentWindow;
 const {T,scene,table,cam,camera,renderer,stage}=game.orbit;
 const shot=(await (await fetch('/promo/take.json')).json())[11915];
 const on=new Uint8Array(323), flashing=new Uint8Array(323);
 for (const id of shot.on) on[id]=1;
 for (const id of shot.flashing) flashing[id]=1;
 shot.ball.visible=false;
 camera.cycle();
 game.orbitCapture({...shot,on,flashing}, 200000);
 for (const [x,y,z,col,pwr] of [[-6,2,0,0x126dff,4.6],[5,3,-5,0xff7a29,2.4],[2,4,10,0x607dff,1.2]]) {
    const l=new T.DirectionalLight(col,pwr);l.position.set(x,y,z);scene.add(l);
 }
 renderer.setPixelRatio(1);renderer.setClearColor(0,0);
 renderer.toneMappingExposure=1.12;
 window.shoot=([yaw,tilt,roll,dist],n)=>{
  renderer.setSize(n,n,false);
  const a=yaw*Math.PI/180,b=tilt*Math.PI/180;
  cam.aspect=1;cam.position.set(Math.sin(a)*Math.cos(b)*dist, Math.sin(b)*dist, Math.cos(a)*Math.cos(b)*dist);
  cam.lookAt(0,0,0); cam.rotateZ(roll*Math.PI/180);cam.fov=46;
  cam.updateProjectionMatrix();cam.updateMatrixWorld();
  const corners=[];
  for (const x of [-4.65,4.65]) for (const z of [-8.18,8.18]) for(const y of [-.7,.34]) corners.push(new T.Vector3(x,y,z).project(cam));
  const bounds=axis=>[Math.min(...corners.map(c=>c[axis])),Math.max(...corners.map(c=>c[axis]))];
  const [x0,x1]=bounds('x'),[y0,y1]=bounds('y');
  const k=1.96/Math.max(x1-x0,y1-y0);
  const m=cam.projectionMatrix.elements;m[0]*=k;m[5]*=k;m[8]=k*(x1+x0)/2;m[9]=k*(y1+y0)/2;
  cam.projectionMatrixInverse.copy(cam.projectionMatrix).invert();renderer.render(scene,cam);
  return stage.toDataURL('image/png').split(',')[1];
 };
}"""


def main():
    size = 2640 if len(sys.argv) > 1 else 800
    poses = list(map(int, sys.argv[1:])) or list(range(len(VIEWS)))
    dst = WORK / "cover-shots"
    dst.mkdir(exist_ok=True, parents=True)
    server, url = boot_server()
    try:
        with sync_playwright() as pw:
            browser = pw.chromium.launch(
                channel="chromium",
                headless=True,
                args=[
                    "--enable-gpu",
                    "--use-angle=d3d11",
                    "--disable-renderer-backgrounding",
                ],
            )
            page = page_for(browser, url)
            page.evaluate(INIT)
            sheet = Image.new("RGB", (1350, 2 * 470), "#101734")
            for i in poses:
                raw = page.evaluate("params=>window.shoot(...params)", [VIEWS[i], size])
                im = Image.open(BytesIO(base64.b64decode(raw))).convert("RGBA")
                im = im.crop(im.getbbox())
                print("Camera", i, im.size, flush=True)
                if size > 800:
                    im.save(dst / f"table-{i}.png")
                im.thumbnail((440, 430), Image.Resampling.LANCZOS)
                x = i % 3 * 450
                y = i // 3 * 470
                sheet.paste(im, (x + 225 - im.width // 2, y + 220 - im.height // 2), im)
                ImageDraw.Draw(sheet).text((x + 170, y + 438), f"{i}   {VIEWS[i]}")
            if size == 800:
                sheet.save(dst / "views.jpg", quality=93)
            browser.close()
    finally:
        server.shutdown()


if __name__ == "__main__":
    main()

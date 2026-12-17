"""Export polished 16:10 Bilibili cover and 16:9 preview using project-native artwork."""
from pathlib import Path
from PIL import Image,ImageOps,ImageDraw,ImageFont,ImageFilter,ImageEnhance
import math,random
ROOT=Path(__file__).resolve().parents[1];OUT=ROOT/'promo/release';FONT=Path('C:/Windows/Fonts')
def make():
 OUT.mkdir(parents=True,exist_ok=True)
 main=Image.open(ROOT/'artifacts/flight-showcase.png').convert('RGB')
 # Real project screenshot: the 3D cabinet is a first-party screenshot, never an invented key art render.
 crop=main.crop((375,38,1005,800)).resize((600,726),Image.Resampling.LANCZOS)
 def render(w,h,filename):
  im=Image.new('RGB',(w,h),'#050914');pix=im.load();random.seed(702)
  # Custom deep-orbit background, restrained star detail, and warm launch-light haze.
  for y in range(h):
   for x in range(w):
    k=max(0,1-math.sqrt(((x-w*.31)/(w*.63))**2+((y-h*.48)/(h*.93))**2))*0.10
    pix[x,y]=(int(4+11*k),int(8+22*k),int(17+42*k))
  d=ImageDraw.Draw(im,'RGBA')
  for i in range(155):
   x=random.randrange(w);y=random.randrange(h);r=random.choices([1,2,3],[.8,.17,.03])[0];d.ellipse((x-r,y-r,x+r,y+r),fill=(189,212,249,random.randint(18,102)))
  title_font=ImageFont.truetype(str(FONT/'NotoSansSC-VF.ttf'),86);title_font.set_variation_by_axes([760])
  sub_font=ImageFont.truetype(str(FONT/'NotoSansSC-VF.ttf'),27);sub_font.set_variation_by_axes([520])
  en_font=ImageFont.truetype(str(FONT/'bahnschrift.ttf'),19)
  mono=ImageFont.truetype(str(FONT/'consola.ttf'),13)
  if w==1146:
   x,y,iw,ih=603,53,488,611;size=86
  else:
   x,y,iw,ih=1010,65,822,930;size=124;title_font=ImageFont.truetype(str(FONT/'NotoSansSC-VF.ttf'),size);title_font.set_variation_by_axes([760]);sub_font=ImageFont.truetype(str(FONT/'NotoSansSC-VF.ttf'),39);sub_font.set_variation_by_axes([520]);en_font=ImageFont.truetype(str(FONT/'bahnschrift.ttf'),26);mono=ImageFont.truetype(str(FONT/'consola.ttf'),17)
  # Drop-shadowed optical image card.
  shadow=Image.new('RGBA',(w,h));sd=ImageDraw.Draw(shadow);sd.rounded_rectangle((x-9,y+8,x+iw+9,y+ih+8),radius=19,fill=(0,0,0,178));shadow=shadow.filter(ImageFilter.GaussianBlur(21));im=Image.alpha_composite(im.convert('RGBA'),shadow)
  clip=Image.new('L',(iw,ih));ImageDraw.Draw(clip).rounded_rectangle((0,0,iw-1,ih-1),radius=15,fill=255)
  # Apply a very restrained film finish; keep original gameplay colors faithful.
  art=ImageOps.fit(crop,(iw,ih),Image.Resampling.LANCZOS,centering=(.48,.45));art=ImageEnhance.Color(art).enhance(1.06)
  im.paste(art,(x,y),clip);d=ImageDraw.Draw(im,'RGBA');d.rounded_rectangle((x,y,x+iw,y+ih),radius=15,outline=(227,199,158,168),width=2)
  bx=61 if w==1146 else 90;top=39 if w==1146 else 66
  d.rounded_rectangle((bx,top,bx+252,top+37),radius=4,fill=(10,24,43,228),outline=(244,164,91,103),width=1);d.text((bx+13,top+10),'SPACE CADET   /   ORBIT 03',font=mono,fill='#ffba72')
  if w==1146:
   title_font=ImageFont.truetype(str(FONT/'NotoSansSC-VF.ttf'),70);title_font.set_variation_by_axes([770])
   lines=[('把这张球台',119),('做成真正',207),('的 3D 弹球',295)]
   tx=62
  else:
   lines=[('老式弹球',234),('真的立体了',390)]
   tx=91
  for word,yy in lines:
   d.text((tx+2,yy+3),word,font=title_font,fill=(3,7,16,180),stroke_width=1,stroke_fill=(3,7,16,160));d.text((tx,yy),word,font=title_font,fill='#f6f4f1',stroke_width=0)
  sy=390 if w==1146 else 550
  d.rounded_rectangle((tx,sy,tx+62,sy+3),radius=1,fill=(255,173,96,240));
  d.text((tx,sy+23),'WASM规则 · 实时物理',font=sub_font,fill='#cad6e4')
  y2=sy+(57 if w==1146 else 77)
  d.text((tx,y2),'3D LIVE   ·   2D CLASSIC   ·   NEON CIRCUIT',font=en_font,fill='#9cafc5')
  byy=h-65 if w==1146 else h-88
  d.line((bx,byy-18,w-58,byy-18),fill=(152,176,205,58),width=1);footer=ImageFont.truetype(str(FONT/'NotoSansSC-VF.ttf'),15 if w==1146 else 19);footer.set_variation_by_axes([520]);d.text((bx,byy),'独立项目 · 非官方作品',font=footer,fill='#a7b8ca')
  im.convert('RGB').save(OUT/filename,quality=96 if filename.endswith('.jpg')else None,optimize=True)
 render(1146,717,'太空军校生-B站封面.png');render(1920,1080,'太空军校生-视频缩略图.jpg')
 print('16:10 B站封面 + 16:9 预览图 exported.')
if __name__=='__main__':
 from PIL import ImageOps
 make()


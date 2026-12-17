"""Build the HD material sheet in game coordinates. The reference is a frame of the bundled CC0 table."""
from pathlib import Path
from PIL import Image, ImageDraw, ImageFont, ImageFilter
import math,random
root=Path(__file__).resolve().parents[1]; S=4
ref=Image.open(root/'artifacts/cadet-frame.png').convert('RGB');out=root/'public/hd';out.mkdir(exist_ok=True);ref.save(out/'reference.png')
clean=ref.filter(ImageFilter.MedianFilter(3));im=Image.blend(ref,clean,.44).resize((600*S,416*S),Image.Resampling.LANCZOS);d=ImageDraw.Draw(im)
def box(v):return tuple(round(a*S) for a in v)
def rect(v,c):d.rectangle(box(v),fill=c)
def oval(v,c):d.ellipse(box(v),fill=c)
def line(v,c,w=1):d.line([box(p) for p in v],fill=c,width=max(1,int(w*S)),joint='curve')
def text(x,y,msg,size,col,face='arialbd.ttf',anchor='mm'):d.text(box((x,y)),msg,fill=col,font=ImageFont.truetype('C:/Windows/Fonts/'+face,round(size*S)),anchor=anchor)
def ellipse(cx,cy,rx,ry,colors):
 for i,col in enumerate(colors):
  k=1-i/len(colors);oval((cx-rx*k,cy-ry*k,cx+rx*k,cy+ry*k),col)
def blend(a,b,t):return tuple(round(x+(y-x)*t) for x,y in zip(a,b))
# Milled steel outer lip: reflections follow the perimeter, not a global sharpen filter.
for a,z in [((75,2),(4,415)),((281,2),(357,415)),((75,2),(281,2))]:
 line([a,z],'#252b32',2.2);line([a,z],'#a9b2b9',.65)
# Original illustration, arranged against the live table (no reference screenshot pixels).
from PIL import ImageChops
# Transparent ink preserves the substrate's rails and texture.
def ink(poly,color,amount):
 global im,d
 mask=Image.new('L',im.size);ImageDraw.Draw(mask).polygon([box(p) for p in poly],fill=amount)
 im=Image.composite(Image.blend(im,ImageChops.screen(im,Image.new('RGB',im.size,color)),.86),im,mask);d=ImageDraw.Draw(im)
ink([(115,26),(251,30),(277,93),(253,181),(265,294),(204,380),(151,379),(95,306),(117,220),(149,181),(91,115)],'#15366c',170)
ink([(59,138),(86,125),(125,132),(153,157),(156,178),(125,190),(107,173),(99,202),(97,245),(76,291),(54,282),(50,219)],'#b072de',210)
ink([(269,43),(287,51),(302,141),(288,144)],'#a94b31',200)
ink([(304,207),(319,211),(335,371),(316,370)],'#bd603d',180)
def poly(points,col):d.polygon([box(q) for q in points],fill=col)
# Lower-field violet exhaust burst and red-edged slings.
poly([(123,412),(150,389),(133,352),(161,383),(153,336),(176,380),(183,340),(189,379),(213,343),(201,386),(231,363),(212,395),(239,411)],'#593675')
poly([(148,410),(165,393),(160,361),(179,389),(185,367),(188,390),(211,370),(199,397),(214,412)],'#965dad')
for pts in [[(105,275),(129,334),(102,320),(105,275)],[(257,275),(233,334),(260,320),(257,275)]]:
 line(pts,'#431c2d',2.5);line(pts,'#bf5444',.8)
# Concentric blue and amber rank dial and numbered tick ring.
cx,cy=181.8,268
ellipse(cx,cy,39,37,['#102441','#395287','#1d355b','#162948'])
for i in range(104):
 t=i/104;r=26*(1-t);x=cx-2*t;y=cy-4*t;oval((x-r,y-r,x+r,y+r),blend((17,30,53),(31,162,185),t))
for i in range(20):
 a=i*math.tau/20;x=cx+math.cos(a)*37;y=cy+math.sin(a)*35;ellipse(x,y,3,3,['#0a1922','#223f69','#293963'])
for i in range(9):
 a=i*math.tau/9;x=cx+math.cos(a)*22;y=cy+math.sin(a)*21;ellipse(x,y,2.8,2.8,['#3a2225','#76311d','#a95b29'])
for i in range(64):
 a=i*math.tau/64;line([(cx+math.cos(a)*28,cy+math.sin(a)*27),(cx+math.cos(a)*29.5,cy+math.sin(a)*28.5)],'#547888',.36)
# Printed red return arrow on the right lane.
poly([(207,201),(219,181),(218,188),(237,166),(228,172),(241,151),(238,175),(233,173),(222,191),(226,190)],'#ad4339')
# Turn the seven fixed bumper caps into enamel and polished steel, with directional specular light.
for x,y,r in [(101,42,9),(162,96,9.5),(203,89,9.3),(182,123,10),(51,216,7.5),(85,223,7.4),(61,240,7.6)]:
 ellipse(x,y,r,r*.92,['#101721','#555f69','#b6c3c9','#414d57','#1f2934']);rr=r*.74
 for i in range(42):
  t=i/42;rx=rr*(1-t);cx=x-t*rr*.28;cy=y-t*rr*.38;oval((cx-rx,cy-rx*.91,cx+rx,cy+rx*.91),blend((119,24,28),(250,130,87),t))
 oval((x-r*.33,y-r*.44,x-r*.04,y-r*.28),'#ffe1bc')
for x,y,s in [(171,209,'MISSION'),(177,328,'RANK'),(110,236,'LAUNCH'),(245,153,'HYPERSPACE'),(176,371,'SPACE CADET')]:
 w=len(s)*2.45+4;rect((x-w,y-4.4,x+w,y+4.4),'#778395');rect((x-w+.6,y-3.8,x+w-.6,y+3.8),'#1b2531');text(x,y,s,5.8,'#efd398')
# Recessed gray instrument stack with violet masthead and an original illustrated pilot.
rect((386,8,588,406),'#3a3837');rect((388,10,586,404),'#97938a');rect((390,12,584,402),'#625e59');rect((394,17,580,400),'#070710')
rng=random.Random(48)
for i in range(195):
 x=rng.uniform(396,579);y=rng.uniform(19,177);r=rng.choice([.18,.25,.55]);oval((x-r,y-r,x+r,y+r),rng.choice(['#6f90ad','#b9add1','#395279']))
text(491,29,'3D PINBALL',9,'#c5a4fc');text(486,50,'Space Cadet',27,'#b493e4','georgiab.ttf')
# Saucer in three-quarter view; glass canopy, pilot silhouette, engine flare.
poly([(533,106),(554,91),(561,92),(550,110)],'#ac6844');poly([(551,98),(562,90),(557,99),(568,96),(556,105)],'#ffb24c')
ellipse(497,117,50,13,['#322b42','#625970','#9190a0','#c6bec3']);poly([(449,118),(482,96),(536,97),(550,109),(509,121),(483,126)],'#ada7a9');poly([(449,118),(480,113),(499,121),(485,129)],'#716e80');line([(452,118),(480,114),(507,121),(542,110)],'#e5d7c2',1.1)
ellipse(507,99,22,17,['#4e5064','#839db1','#546e92','#353d64']);oval((500,86,513,100),'#d9ab76');oval((499,85,514,91),'#c6cbd6');poly([(493,107),(502,99),(511,100),(521,106),(519,111),(493,112)],'#9970b5');line([(497,107),(489,106),(485,101)],'#e2b485',1.8)
# Hand-inked visor, headset, glove and hull seams remain legible at game size.
poly([(500,90),(503,89),(509,90),(510,93),(505,94),(502,93)],'#365574');line([(502,90),(505,90),(507,91)],'#b0dbda',.7)
line([(510,94),(512,95),(509,96)],'#8f6352',.7);d.arc(box((504,92,511,98)),15,117,fill='#7e463e',width=2)
oval((499.5,90,502,94),'#7d6a72');line([(500,93),(502,96),(506,96)],'#535164',.65)
line([(496,104),(500,107),(503,106)],'#d3adcc',1.1);oval((486,102,490,105),'#e8bb8d')
for x,y in [(461,117),(469,118),(477,120),(511,117),(521,113),(534,110)]:oval((x,y,x+1,y+.85),'#575663')
line([(457,116),(472,111),(483,111)],'#ede2c8',.6);line([(514,112),(532,107),(538,101)],'#d8ccc4',.65)
for i in range(4):oval((466+i*9,119+i*.15,468+i*9,120.5+i*.15),'#faad65')
text(530,162,'BALL',10,'#c75046');
for l,t,r,bt in [(396,178,579,217),(396,225,579,278),(396,285,579,397)]:
 rect((l-2,t-2,r+2,bt+2),'#a5a096');rect((l-1,t-1,r+2,bt+2),'#464340');rect((l,t,r,bt),'#000000')
im.save(out/'playfield.webp',quality=95,method=6)

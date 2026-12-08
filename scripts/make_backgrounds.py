# GH Show built-in still backgrounds (original, made by code). Usage: python make_backgrounds.py <out_dir>
import numpy as np
from PIL import Image, ImageFilter
import sys, os
OUT=sys.argv[1] if len(sys.argv)>1 else 'assets/backgrounds'
os.makedirs(OUT, exist_ok=True)
W,H=1920,1080
rng=np.random.default_rng(42)
y,x=np.mgrid[0:H,0:W].astype(np.float32)
nx,ny=x/W,y/H
def hexc(h): h=h.lstrip('#'); return np.array([int(h[i:i+2],16) for i in (0,2,4)],np.float32)
def save(a,name):
    a=np.clip(a,0,255)
    a=a+rng.normal(0,1.6,a.shape)  # tiny grain to stop banding
    Image.fromarray(np.clip(a,0,255).astype(np.uint8)).save(os.path.join(OUT, f'{name}.jpg'),quality=92)
def blobs(base, spots, blur=0):
    a=np.zeros((H,W,3),np.float32)+hexc(base)
    for cx,cy,r,col,s in spots:
        d=np.sqrt(((nx-cx)*W/H)**2+(ny-cy)**2)
        w=np.exp(-(d/r)**2)*s
        a=a*(1-w[...,None])+hexc(col)*w[...,None]
    return a
def vignette(a,k=0.55):
    d=np.sqrt(((nx-.5)*1.2)**2+(ny-.5)**2)
    return a*(1-k*np.clip(d*1.4,0,1)[...,None]**2)

# 1 Midnight blue mesh
save(vignette(blobs('#070b1a',[(.2,.25,.55,'#1b2f6b',.9),(.85,.8,.6,'#2a1a5e',.8),(.6,.1,.35,'#123a66',.6)])),'01-midnight')
# 2 Purple worship
save(vignette(blobs('#0d0618',[(.15,.8,.6,'#4b1d6e',.85),(.9,.2,.55,'#2b1a6b',.8),(.5,.5,.3,'#5a2a7a',.35)])),'02-purple-glow')
# 3 Warm sunrise (dark top)
a=blobs('#120806',[(.5,1.05,.7,'#8a3a12',.95),(.2,.9,.4,'#a2541c',.5),(.85,.95,.45,'#6b2210',.6)])
save(vignette(a,.4),'03-sunrise')
# 4 Teal ocean
save(vignette(blobs('#031214',[(.3,.7,.6,'#0d4f55',.85),(.8,.3,.5,'#0a3a4f',.8)])),'04-teal-deep')
# 5 Aurora bands
a=np.zeros((H,W,3),np.float32)+hexc('#04080f')
for k,(col,amp,ph,yc,wid) in enumerate([('#1f8a6a',.08,0,.35,.09),('#2a5fa8',.06,1.7,.45,.11),('#6a3fa0',.05,3.1,.55,.08)]):
    band=yc+amp*np.sin(nx*6.0+ph)+.03*np.sin(nx*17+ph*2)
    w=np.exp(-((ny-band)/wid)**2)*0.75*(0.6+0.4*np.sin(nx*3+ph))
    a=a*(1-w[...,None])+hexc(col)*w[...,None]
img=Image.fromarray(np.clip(a,0,255).astype(np.uint8)).filter(ImageFilter.GaussianBlur(18))
save(vignette(np.asarray(img,np.float32),.5),'05-aurora')
# 6 Light rays from top
a=np.zeros((H,W,3),np.float32)+hexc('#05070c')
ang=np.arctan2(nx-.5, ny+.25)
rays=(0.5+0.5*np.sin(ang*38))**6*np.exp(-ny*2.2)*0.5
glow=np.exp(-(((nx-.5)*1.6)**2+(ny+.05)**2)/0.12)*0.6
w=np.clip(rays+glow,0,1)
a=a*(1-w[...,None])+hexc('#d9c9a0')*w[...,None]
img=Image.fromarray(np.clip(a,0,255).astype(np.uint8)).filter(ImageFilter.GaussianBlur(6))
save(np.asarray(img,np.float32)*0.75,'06-light-rays')
# 7 Bokeh gold
a=blobs('#0a0703',[(.5,.5,.8,'#1c1307',.8)])
lay=np.zeros((H,W),np.float32); col=np.zeros((H,W,3),np.float32)
for i in range(70):
    cx,cy=rng.uniform(0,1),rng.uniform(0,1); r=rng.uniform(.012,.05); s=rng.uniform(.15,.55)
    d=np.sqrt(((nx-cx)*W/H)**2+(ny-cy)**2)
    disk=np.clip((r-d)/0.004,0,1)*s
    c=hexc(rng.choice(['#e8b24a','#f0c870','#c98a3a','#ffd98a']))
    a=a*(1-disk[...,None])+c*disk[...,None]
img=Image.fromarray(np.clip(a,0,255).astype(np.uint8)).filter(ImageFilter.GaussianBlur(5))
save(vignette(np.asarray(img,np.float32)*0.62,.5),'07-bokeh-gold')
# 8 Bokeh blue
a=blobs('#03060d',[(.5,.5,.8,'#081428',.8)])
for i in range(70):
    cx,cy=rng.uniform(0,1),rng.uniform(0,1); r=rng.uniform(.012,.05); s=rng.uniform(.15,.5)
    d=np.sqrt(((nx-cx)*W/H)**2+(ny-cy)**2)
    disk=np.clip((r-d)/0.004,0,1)*s
    c=hexc(rng.choice(['#4a8ae8','#70b0f0','#3a6ac9','#8ac8ff']))
    a=a*(1-disk[...,None])+c*disk[...,None]
img=Image.fromarray(np.clip(a,0,255).astype(np.uint8)).filter(ImageFilter.GaussianBlur(5))
save(vignette(np.asarray(img,np.float32)*0.62,.5),'08-bokeh-blue')
# 9 Soft charcoal (plain, for Bible)
save(vignette(blobs('#121418',[(.5,.4,.7,'#1d2027',.9)]),.5),'09-charcoal')
# 10 Deep red / crimson (communion)
save(vignette(blobs('#100405',[(.3,.3,.6,'#4a0f17',.85),(.8,.85,.5,'#3a0b1c',.8)])),'10-crimson')
# 11 Forest green
save(vignette(blobs('#040c07',[(.25,.75,.6,'#143d24',.85),(.8,.25,.5,'#0f3a2e',.75)])),'11-forest')
# 12 Dawn gradient (blue to warm)
a=(1-ny)[...,None]*hexc('#0c1530')+ny[...,None]*hexc('#3a1f2a')
a=a*(1-0)+0
a=blobs('#000000',[])*0+a
w=np.exp(-(((nx-.5)*1.3)**2+((ny-1.0)/.6)**2))*.6
a=a*(1-w[...,None])+hexc('#a0552a')*w[...,None]
save(vignette(a,.45),'12-dawn')
print('ok')

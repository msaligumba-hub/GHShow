# GH Show built-in moving backgrounds: seamless 20-second loops. Usage: python make_motion.py <name> <out_dir>
import numpy as np, subprocess, sys, os
W,H=960,540; FPS=30; T=20; N=FPS*T
y,x=np.mgrid[0:H,0:W].astype(np.float32); nx,ny=x/W,y/H; AR=W/H
rng=np.random.default_rng(7)
dither=rng.normal(0,1.2,(H,W,1)).astype(np.float32)
def hexc(h): h=h.lstrip('#'); return np.array([int(h[i:i+2],16) for i in (0,2,4)],np.float32)
VIG=1-0.5*np.clip(np.sqrt(((nx-.5)*1.2)**2+(ny-.5)**2)*1.4,0,1)[...,None]**2
def blend(a,w,c): return a*(1-w[...,None])+c*w[...,None]
TAU=2*np.pi

def bokeh(palette,base,glow,fade):
    n=46
    P=dict(x=rng.uniform(0,1,n),y=rng.uniform(0,1,n),r=rng.uniform(.012,.045,n),s=rng.uniform(.18,.5,n),
           c=[hexc(palette[i%len(palette)]) for i in range(n)],ph=rng.uniform(0,TAU,n),k=rng.integers(1,3,n),
           sx=rng.uniform(.01,.03,n))
    B=blend(np.zeros((H,W,3),np.float32)+hexc(base),np.exp(-(((nx-.5)*AR)**2+(ny-.5)**2)/.5)*.8,hexc(glow))
    def f(t):
        a=B.copy(); u=t/T
        for i in range(n):
            cy=((P['y'][i]-u)%1)*1.2-.1
            cx=P['x'][i]+P['sx'][i]*np.sin(TAU*u+P['ph'][i])
            d=np.sqrt(((nx-cx)*AR)**2+(ny-cy)**2); r=P['r'][i]
            tw=.65+.35*np.sin(TAU*u*P['k'][i]+P['ph'][i])
            w=np.clip((r-d)/(r*.35),0,1)*P['s'][i]*tw*fade
            a=blend(a,w,P['c'][i])
        return a*VIG
    return f

def aurora(t):
    u=t/T; a=np.zeros((H,W,3),np.float32)+hexc('#04080f')
    for col,amp,ph,yc,wid,k in [('#1f8a6a',.08,0,.36,.10,1),('#2a5fa8',.06,1.7,.47,.12,1),('#6a3fa0',.05,3.1,.57,.09,2)]:
        p=ph+TAU*u*k
        band=yc+amp*np.sin(nx*5.0+p)+.025*np.sin(nx*11-p)
        w=np.exp(-((ny-band)/wid)**2)*.7*(.55+.45*np.sin(nx*3+p*1.0))
        a=blend(a,w,hexc(col))
    return a*VIG

def rays(t):
    u=t/T; a=np.zeros((H,W,3),np.float32)+hexc('#05070c')
    ang=np.arctan2(nx-.5,ny+.25)+.035*np.sin(TAU*u)
    r=(0.5+0.5*np.sin(ang*38))**6*np.exp(-ny*2.2)*(.42+.08*np.sin(TAU*u*2+ang*6))
    g=np.exp(-(((nx-.5)*1.6)**2+(ny+.05)**2)/0.12)*(.55+.05*np.sin(TAU*u))
    a=blend(a,np.clip(r+g,0,1),hexc('#d9c9a0'))
    return a*.75

def mesh(t):
    u=t/T; a=np.zeros((H,W,3),np.float32)+hexc('#070b1a')
    for cx,cy,rad,col,s,R,ph in [(.25,.3,.55,'#1b2f6b',.9,.12,0),(.8,.75,.6,'#2a1a5e',.8,.1,2),(.6,.15,.35,'#123a66',.6,.15,4),(.4,.8,.4,'#3a1f6e',.45,.12,1)]:
        X=cx+R*np.cos(TAU*u+ph); Y=cy+R*.6*np.sin(TAU*u+ph)
        d=np.sqrt(((nx-X)*AR)**2+(ny-Y)**2)
        a=blend(a,np.exp(-(d/rad)**2)*s,hexc(col))
    return a*VIG

jobs={'motion-01-gold-bokeh':bokeh(['#e8b24a','#f0c870','#c98a3a','#ffd98a'],'#0a0703','#1c1307',.62),
      'motion-02-blue-bokeh':bokeh(['#4a8ae8','#70b0f0','#3a6ac9','#8ac8ff'],'#03060d','#081428',.62),
      'motion-03-aurora':aurora,'motion-04-light-rays':rays,'motion-05-midnight-drift':mesh}
name=sys.argv[1]; OUT=sys.argv[2] if len(sys.argv)>2 else 'assets/backgrounds'; os.makedirs(OUT, exist_ok=True); f=jobs[name]
cmd=['ffmpeg','-y','-loglevel','error','-f','rawvideo','-pix_fmt','rgb24','-s',f'{W}x{H}','-r',str(FPS),'-i','-',
     '-vf','scale=1920:1080:flags=lanczos','-c:v','libx264','-preset','veryfast','-crf','20','-pix_fmt','yuv420p','-movflags','+faststart',
     os.path.join(OUT, f'{name}.mp4')]
p=subprocess.Popen(cmd,stdin=subprocess.PIPE)
for i in range(N):
    fr=np.clip(f(i/FPS)+dither,0,255).astype(np.uint8)
    p.stdin.write(fr.tobytes())
p.stdin.close(); p.wait(); print(name,'done')

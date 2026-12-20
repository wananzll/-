import sys,numpy as np
from PIL import Image,ImageFilter
old=np.asarray(Image.open(sys.argv[1]).convert('RGBA')).astype(float); body=np.asarray(Image.open(sys.argv[2]).convert('RGBA'))
H,W=body.shape[:2]; yy,xx=np.mgrid[:H,:W]; zone=(xx>195)&(yy>165)&(yy<262)
P=lambda m:Image.fromarray((m*255).astype('uint8'))
near=np.asarray(P(body[...,3]>30).filter(ImageFilter.MaxFilter(11)))>0
core=zone&(old[...,3]>30)&~near
seen=np.zeros_like(core); cy,cx=np.where(core); st=[(int(np.median(cy)),int(np.median(cx)))]
while st:
    y,x=st.pop()
    if 0<=y<H and 0<=x<W and core[y,x] and not seen[y,x]: seen[y,x]=1; st+=[(y+1,x),(y-1,x),(y,x+1),(y,x-1)]
core=seen; cy,cx=np.where(core); mid=(cy.min()+cy.max())/2; half=(cy.max()-cy.min())/2
xe=cx[np.abs(cy-mid)<2].min()
out=np.zeros_like(old); out[core]=old[core]
ext=~core&zone&(xx<xe+24)&(((xx-xe-6)/38)**2+((yy-mid)/(half*.84))**2<1)
iy,ix=np.where(core&(old[...,3]>220))
for y,x in np.argwhere(ext):
    k=np.argsort((iy-y)**2+(ix-x)**2)[:25]; out[y,x,:3]=np.median(old[iy[k],ix[k],:3],0)
out[ext,3]=255
a=np.asarray(Image.fromarray(out[...,3].astype('uint8')).filter(ImageFilter.GaussianBlur(.7))); out[...,3]=np.where(ext,a,out[...,3])
print('mid',mid,'xe',xe,'core',core.sum(),'ext',ext.sum())
Image.fromarray(out.clip(0,255).astype('uint8'),'RGBA').save(sys.argv[3])

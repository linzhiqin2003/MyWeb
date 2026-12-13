"""LZQ / The reader. Build, reimport and photograph the seated atelier figure.

Blender 5.2.3 LTS
blender --background --factory-startup --python-exit-code 1 --python build_tarot_master.py
Optional arguments after -- : --draft (small proofs), --check (skip photos).

All modelling functions use metres and the glTF axes. Only the Blender datablock
boundary changes basis. No external files, linked libraries, armature or codecs.
"""
import bpy
import sys
import json
import struct
import math
from math import sin, cos, sqrt, pi, tau, radians
from pathlib import Path
from mathutils import Vector as V, Matrix, Quaternion
from mathutils.bvhtree import BVHTree
import numpy as np

HERE = Path(__file__).resolve().parent
GLB = HERE.parents[2] / "frontend/src/assets/tarot-atelier/tarot-master.glb"
PHOTOS = HERE / "renders"
PHOTOS.mkdir(exist_ok=True)
GLB.parent.mkdir(exist_ok=True, parents=True)
DRAFT = "--draft" in sys.argv
CHECK = "--check" in sys.argv
bpy.ops.wm.read_factory_settings(use_empty=True)
bpy.context.preferences.filepaths.save_version = 0

X, Y, Z = V((1,0,0)), V((0,1,0)), V((0,0,1))
ZERO = V((0,0,0))
BASIS = Matrix(((1,0,0),(0,0,-1),(0,1,0)))
def bvec(p):
    return BASIS @ V(p)

def power(x, a):
    return math.copysign(abs(x)**a, x)

def mix(a, b, t):
    return (1-t)*a+t*b

def rgb(hexcode):
    return np.array(list(bytes.fromhex(hexcode)), np.float32)/255.

def linear(hexcode):
    c = rgb(hexcode)
    return tuple(np.where(c < .04045, c/12.92, ((c+.055)/1.055)**2.4))

# Small, tileable base-colour maps. These pack into both files. The ribbed
# knit and the crown share thread density independently of their mesh density.
def swatch(label, values):
    h,w,_ = values.shape
    a = np.ones((h,w,4), dtype=np.float32)
    a[:,:,:3] = np.round(np.clip(values,0,1)*255)/255
    img = bpy.data.images.new(label, w, h, alpha=False, float_buffer=False)
    img.pixels.foreach_set(a.ravel())
    img.update()
    img.pack()
    return img

def pigment(label, base, rough=.6, metal=0., texture=None, alpha=1., glow=0., spec=.36):
    m = bpy.data.materials.new('Mat_'+label)
    m.use_backface_culling = True
    color = (*linear(base),1.)
    m.diffuse_color = (*color[:3],alpha)
    m.roughness, m.metallic = rough, metal
    nt = m.node_tree
    p = nt.nodes.get('Principled BSDF')
    p.inputs['Base Color'].default_value = color
    p.inputs['Roughness'].default_value = rough
    p.inputs['Metallic'].default_value = metal
    p.inputs['Specular IOR Level'].default_value = spec
    if texture is not None:
        tex = nt.nodes.new('ShaderNodeTexImage')
        tex.location = (-390,270)
        tex.image = texture
        nt.links.new(tex.outputs[0], p.inputs['Base Color'])
    if alpha < 1:
        p.inputs['Alpha'].default_value = alpha
        m.surface_render_method = 'BLENDED'
        m.use_transparency_overlap = False
    if glow:
        p.inputs['Emission Color'].default_value = color
        p.inputs['Emission Strength'].default_value = glow
    return m

rng = np.random.default_rng(397)
v,u = np.mgrid[0:128,0:128]/128.
def weave(name, color, amplitude, kind):
    thread = np.cos(tau*(u*48+v*kind))*np.sin(tau*v*40)
    fleck = .56*rng.standard_normal(u.shape)+.72*thread
    if kind == 0:
        fleck += 2.2*np.cos(16*tau*u)
    return swatch(name, rgb(color)+fleck[:,:,None]*amplitude/255)

cotton = weave('Graphite • twill','292930',5,16)
fleece = weave('Soot • jersey','30323b',5,32)
ribbed = weave('Soot • rib knit','252631',4,0)
v,u = np.mgrid[0:256,0:256]/256.
grain = u*13 + .54*np.sin(tau*(u*3+v))+.4*np.cos(tau*(2*v-u))
figure = np.sin(tau*grain)+.43*np.sin(tau*grain*3)+.18*np.cos(tau*(u*51-v*5))
figure += .44*np.sin(tau*(u*4+v))+.22*rng.standard_normal(u.shape)
timber = swatch('Walnut • quarter cut',rgb('643827')+figure[:,:,None]*np.array([.043,.026,.018]))
# Planar cheek glaze. Ears and hands sample a clean portion of this same slip.
xx,yy = abs(u-.5)*.54, 1.10+v*.54
blush = np.exp(-((xx-.143)/.049)**2-((yy-1.277)/.024)**2)
wash = np.exp(-((xx-.155)/.09)**2-((yy-1.275)/.059)**2)
lip = np.exp(-(xx/.053)**2-((yy-1.212)/.020)**2)
rosy = (.66*blush+.24*wash+.15*lip)[:,:,None]
porcelain = swatch('Apricot • cheek glaze',mix(rgb('ffcd98'),rgb('ff806d'),rosy))
skin = pigment('Skin','ffcd98',.56,texture=porcelain)
earpink = pigment('EarRose','e58867',.64)
hair = pigment('Hair','251b1e',.54)
hat = pigment('BucketHat','292930',.85,texture=cotton)
tape = pigment('Binding','191920',.72)
cord = pigment('IvoryThread','fff8e7',.68)
ink = pigment('Ink','281618',.58)
pupil = pigment('Espresso','160f14',.24,spec=.115)
iris = pigment('Chestnut','673320',.34)
light = pigment('Glint','fffdf2',.26,glow=.7)
mouth = pigment('Smile','571f29',.54)
tongue = pigment('Tongue','f27868',.52)
tooth = pigment('Porcelain','fff4dc',.48)
rim = pigment('GlassesFrame','19181d',.32,.57)
glass = pigment('ClearLens','bde2ee',.18,alpha=.023,spec=.085)
hoodie = pigment('Hoodie','30323b',.88,texture=fleece)
rib = pigment('RibKnit','252631',.84,texture=ribbed)
tee = pigment('Tee','1a1922',.9)
zipper = pigment('Pewter','a6a4a1',.42,.65)
silver = pigment('Silver','e6e8e8',.28,.53)
jeans = pigment('Trousers','222129',.85)
canvas = pigment('Canvas','191922',.77)
sole = pigment('Rubber','f6ebd9',.56)
wood = pigment('Walnut','643827',.49,texture=timber)
gold = pigment('AntiqueBrass','d99a4c',.34,.69)
velvet = pigment('Velvet','12544a',.89)
welt = pigment('SilkWelt','45816a',.57)

# Indexed lofts, swept sections and reliefs, grouped by articulation.
parts = {}
class Part:
    def __init__(self, label, center=(0,0,0), parent=None):
        self.label, self.origin, self.parent = 'Master_'+label,V(center),parent
        self.points, self.polys, self.slots, self.data = [],[],[],[]
        parts[self.label] = self
    def add(self,p):
        self.points.append(bvec(V(p)-self.origin))
        return len(self.points)-1
    def face(self,ids,mat,smooth=True,uv=None,flip=False):
        if mat not in self.slots:
            self.slots.append(mat)
        if uv is None:
            uv = [(.035,.78)]*len(ids)
        self.polys.append(ids[::-1] if flip else ids)
        self.data.append((self.slots.index(mat),smooth,uv[::-1] if flip else uv))
    def finish(self):
        m = None
        if self.points:
            m = bpy.data.meshes.new(self.label+'_Sculpt')
            m.from_pydata(self.points,[],self.polys)
            for mat in self.slots:
                m.materials.append(mat)
            uv = m.uv_layers.new(name='Surface')
            for poly,(i,smooth,coords) in zip(m.polygons,self.data):
                poly.material_index,poly.use_smooth = i,smooth
                for j,xy in zip(poly.loop_indices,coords):
                    uv.uv[j].vector = xy
            m.update()
            print(self.label, sum(len(f)-2 for f in self.polys), 'triangles')
        ob = bpy.data.objects.new(self.label,m)
        bpy.context.scene.collection.objects.link(ob)
        self.obj = ob
        if self.parent:
            ob.parent = self.parent.obj
        ob.location = bvec(self.origin-(self.parent.origin if self.parent else ZERO))
        if m is None:
            ob.empty_display_size = .045
        return ob

def strip(part,rows,mat,*,caps=True,loop=True,flip=False,closed=False,flat=False,
          tile=(1,1),projection=None):
    """Rows run from base to tip. First section tangent cross path points out."""
    rows = [list(map(V,row)) for row in rows]
    ix = [[part.add(p) for p in row] for row in rows]
    n = len(rows[0])
    if closed:
        rows.append(rows[0])
        ix.append(ix[0])
    def tex(i,j):
        if projection:
            return projection(rows[i][j%n])
        if mat is skin:
            return (.035,.78)
        return j/n*tile[0], i/(len(ix)-1)*tile[1]
    for i in range(len(ix)-1):
        m = mat[i] if isinstance(mat,list) else mat
        for j in range(n if loop else n-1):
            k = (j+1)%n
            ids = [ix[i][j],ix[i][k],ix[i+1][k],ix[i+1][j]]
            uv = [tex(i,j),tex(i,j+1),tex(i+1,j+1),tex(i+1,j)]
            part.face(ids,m,not flat,uv,flip)
    if caps and not closed and loop:
        for i in (0,-1):
            m = mat[i] if isinstance(mat,list) else mat
            if caps=='arched':
                for j in range(-n//4,n//4):
                    seq=list(dict.fromkeys(k%n for k in (j,j+1,n//2-j-1,n//2-j)))
                    part.face([ix[i][k] for k in seq],m,False,[tex(i,k) for k in seq],flip^(i==0))
            else:
                part.face(ix[i],m,False,[tex(i,j) for j in range(n)],flip^(i==0))

def angles(n):
    return [i*tau/n for i in range(n)]

def lathe(part,mat,n,levels,*,x=0,z=0,powr=1,warp=None,**kw):
    rows=[]
    for i,key in enumerate(levels):
        y,rx,rz,*shift = key
        cx = x+(shift[0] if shift else 0)
        cz = z+(shift[1] if len(shift)>1 else 0)
        row = []
        for t in angles(n):
            p = V((cx+rx*power(sin(t),powr),y,cz+rz*power(cos(t),powr)))
            row.append(warp(p,t,i) if warp else p)
        rows.append(row)
    strip(part,rows,mat,**kw)

def sweep(part,mat,centers,radii,n=7,ref=None,closed=False,aspect=1.,depth=1.,**kw):
    path=list(map(V,centers))
    if isinstance(radii,(float,int)):
        radii = [radii]*len(path)
    rows=[]
    for i,p in enumerate(path):
        prev=path[i-1] if (i or closed) else p
        nxt=path[(i+1)%len(path)] if closed or i<len(path)-1 else p
        tangent=(nxt-prev).normalized()
        if ref is None:
            ref=min((X,Y,Z), key=lambda a: abs(tangent.dot(a)))
        a=(ref-tangent*tangent.dot(ref)).normalized()
        b=a.cross(tangent)
        r=radii[i]
        row = [p+r*(a*depth*sin(t)+b*cos(t)*aspect) for t in angles(n)]
        rows.append(row)
    strip(part,rows,mat,closed=closed,**kw)

def oval(part,mat,c,r,n=10,bands=6,axes=None):
    # True poles to preserve the support plane of small rounded forms.
    ax,ay,az = axes or (X,Y,Z)
    c=V(c)
    a,b,d = ax*r[0],ay*r[1],az*r[2]
    rings=[]
    for i in range(1,bands):
        h = pi*i/bands
        rings.append([part.add(c-b*cos(h)+(a*sin(t)+d*cos(t))*sin(h)) for t in angles(n)])
    lo,hi=part.add(c-b),part.add(c+b)
    for j in range(n):
        k=(j+1)%n
        part.face([lo,rings[0][k],rings[0][j]],mat)
        part.face([hi,rings[-1][j],rings[-1][k]],mat)
        for row,nxt in zip(rings,rings[1:]):
            part.face([row[j],row[k],nxt[k],nxt[j]],mat)

def relief(part,mat,pts,flip=False):
    part.face([part.add(p) for p in pts],mat,False,flip=flip)

CHAIR=Part('Chair')
BODY=Part('BodyRoot',(0,.62,0))
TORSO=Part('Torso',(0,.58,0),BODY)
HEAD=Part('Head',(0,1.17,0),BODY)
def expression(name):
    return Part(name,(0,1.33,.08),HEAD)

OPEN,HAPPY,CLOSED=[expression('Eyes'+e) for e in ('Open','Happy','Closed')]
SMILE,LAUGH,OHH=[expression('Mouth'+e) for e in ('Smile','Open','Surprised')]

# Broad, gently squared cheeks, tapering at the jaw. Features are laid on the
# actual faceted surface, including the variation in depth across both cheeks.
cranium = [
    (1.138,.046,.061,0,.039), (1.150,.102,.110,0,.032),
    (1.178,.157,.154,0,.025), (1.215,.199,.181,0,.017),
    (1.260,.226,.199,0,.010), (1.308,.236,.210,0,.005),
    (1.370,.237,.211,0,.003), (1.423,.229,.202,0,.004),
    (1.472,.211,.183,0,.003), (1.522,.166,.148,0,0),
    (1.557,.095,.092,0,0)]
lathe(HEAD,skin,28,cranium,powr=.855,projection=lambda p:(.5+p.x/.54,(p.y-1.1)/.54))
def front(x,y):
    def section(k):
        _,rx,rz,_,z = k
        dx=abs(x)/rx
        for j in range(7):
            t=j*pi/14
            a,b=sin(t)**.855,sin(t+pi/14)**.855
            if dx<=b:
                return z+rz*mix(cos(t)**.855,abs(cos(t+pi/14))**.855,(dx-a)/(b-a))
        return z
    for a,b in zip(cranium,cranium[1:]):
        if y<=b[0]:
            return mix(section(a),section(b),(y-a[0])/(b[0]-a[0]))
    return 0

def on_face(x,y,offset=.004):
    return (x,y,front(x,y)+offset)

# Rolled pinna with recessed inner bowl. Plane follows the side of the head.
for s in (-1,1):
    center=V((s*.244,1.310,.018))
    normal=V((s*.47,0,.883))
    axis=Y.cross(normal)
    rows=[]
    for scale,depth in ((.3,-.028),(.85,-.016),(1.,.002),(.88,.020),(.54,.026),(.40,.019),(.18,.016)):
        rows.append([center+normal*depth+scale*(axis*(.044*cos(t)+s*.009*sin(t))+Y*.052*sin(t)) for t in angles(12)])
    strip(HEAD,rows,[skin]*4+[earpink]*2)
oval(HEAD,skin,(0,1.310,.213),(.0185,.016,.018),10,5)

# Nape and sideburns. The lower edge follows the hairline above the collar.
def backhair(p,t,i):
    f=max(0,cos(t))
    return p-Z*.047*f**2+Y*((.21*f**1.3 + .018*abs(sin(t))+.009*cos(11*t)) * (1.,.85,.62,.34,0.,0.)[i])
lathe(HEAD,hair,28,[(1.194,.161,.156),(1.215,.199,.193),(1.267,.227,.214),
                     (1.340,.249,.231),(1.465,.247,.222),(1.54,.180,.164)],
      z=-.024,warp=backhair,caps=False)

def lock(base,tip,width,thick,normal=Z,bend=0.):
    a,b=V(base),V(tip)
    tangent=Y.cross(normal).normalized()
    rows=[]
    for k,r in ((0,.70),(.30,1),(.64,.80),(.86,.42),(1,.055)):
        mid=a.lerp(b,k)+normal*(.009*sin(pi*k))+tangent*(bend*sin(pi*k))
        rows.append([mid+tangent*(width*r*sin(t))+normal*(thick*r*cos(t)) for t in angles(6)])
    strip(HEAD,rows,hair,flip=True,caps=False)
for s in (-1,1):
    lock((s*.210,1.475,.099),(s*.219,1.323,.089),.055,.028,V((s*.86,0,.51)),s*.006)
    lock((s*.168,1.498,.145),(s*.207,1.385,.127),.053,.031,V((s*.68,0,.74)),s*.005)
    lock((s*.202,1.353,-.110),(s*.178,1.214,-.083),.046,.029,V((s*.87,0,-.49)),s*.009)
for i,(bx,tx,y,w) in enumerate([(-.108,-.174,1.435,.050),(-.074,-.122,1.456,.052),
                                (-.042,-.038,1.446,.053),(.001,.056,1.457,.055),
                                (.070,.108,1.462,.056),(.099,.181,1.430,.055)]):
    lock((bx,1.511,.198-.94*bx*bx),(tx,y,front(tx,y)+.008),w,.023,
         V((2.6*tx,0,1)).normalized(),-.012 if i>1 else .005)


# The brim is a continuous double-return section. A small wave softens the
# outline, the front sweeps up and the outer hem turns down over the ears.
def hat_wave(t):
    return .019*cos(t)+.0055*sin(3*t+.55)+.006*cos(2*t)+.0019*sin(5*t-.31)
def brim(p,t,i):
    return p+Y*(hat_wave(t)*[.3,.9,1,1,.94,.54,.17,.13,.09,.06,.02,0,0][i])
lathe(HEAD,[tape,tape,tape,hat,hat,hat,tape,hat,hat,hat,hat,hat],40,
      [(1.479,.225,.209),(1.455,.334,.305),(1.456,.343,.315),
       (1.466,.342,.314),(1.475,.331,.303),(1.500,.279,.261),
       (1.510,.263,.245),(1.515,.262,.244),(1.533,.258,.241),
       (1.581,.246,.227),(1.606,.231,.214),(1.618,.206,.190),
       (1.620,.160,.146)],z=-.006,warp=brim,tile=(8,1.7))
for t in angles(54):
    pts=[]
    for a,h in [(-.035,0),(.035,0),(.035,.0052),(-.035,.0052)]:
        d=t+a
        pts.append(((.2616-h*.21)*sin(d),1.524+h+.105*hat_wave(d),
                    (.2441-h*.18)*cos(d)-.006))
    relief(HEAD,cord,pts)
# Dark topstitch just inside the folded brim. The row follows the same
# profile and wave as the twill, including its rise at the forehead.
for t in angles(76):
    stitches=[]
    for a,d in [(-.029,0),(.029,0),(.029,.0035),(-.029,.0035)]:
        u=t+a
        stitches.append(((.320-d)*sin(u),1.482+d*.48+.85*hat_wave(u),
                         (.294-d)*cos(u)-.006))
    relief(HEAD,tape,stitches)
for s in (-1,1):
    for tz in [-.29,.24]:
        a=s*(pi/2+tz)
        c=V((.252*sin(a),1.561,.233*cos(a)-.006))
        n=V((sin(a),.235,cos(a))).normalized()
        w=Y.cross(n).normalized()
        ring=[c+.0095*(w*cos(t)+n.cross(w)*sin(t)) for t in angles(8)]
        sweep(HEAD,rim,ring,.0024,4,ref=n,closed=True)
        relief(HEAD,tape,ring)

# Spectacle fronts bow slightly back at the temples. Each lens is a thin
# translucent disc. The nose pads and the hinges carry the frame.
def lens_z(x):
    return .240-1.31*x*x
for s in (-1,1):
    xc=.104*s
    yc=1.333
    path=[]
    for a in angles(32):
        x=xc+.089*cos(a)
        path.append(V((x,yc+.089*sin(a),lens_z(x))))
    sweep(HEAD,rim,path,.0062,5,ref=Z,closed=True)
    hub=HEAD.add((xc,yc,lens_z(xc)-.0008))
    lens=[HEAD.add(p-Z*.0008) for p in path]
    for j in range(len(lens)):
        HEAD.face([hub,lens[j-1],lens[j]],glass)
    sweep(HEAD,rim,[(s*.193,1.333,.191),(s*.208,1.338,.184),(s*.224,1.342,.156),
                     (s*.246,1.353,.051),(s*.244,1.339,-.008)],
          [.0085,.008,.0056,.006,.006],6,ref=Y)
    # Inset hinge cuff and pin. Keep the lens support and face clearances.
    sweep(HEAD,gold,[(s*.209,1.339,.183),(s*.215,1.340,.174)],
          [.0083,.0075],6,ref=Y,caps=False)
    oval(HEAD,gold,(s*.202,1.338,.194),(.0046,.0046,.003),7,4)
    oval(HEAD,rim,(s*.015,1.317,.227),(.0044,.007,.012),7,4)
sweep(HEAD,rim,[(.016*cos(a),1.328+.009*sin(a),.238+.004*sin(a))
                for a in np.linspace(0,pi,9)],
      [.0058,.0054,.0048,.0046,.0046,.0046,.0048,.0054,.0058],6,ref=Z)
sweep(HEAD,gold,[(.016*cos(a),1.329+.009*sin(a),.242+.004*sin(a))
                 for a in np.linspace(.24*pi,.76*pi,5)],.0015,4,ref=Z,caps=False)

def mark(part,mat,xy,r,off=.005,n=4):
    sweep(part,mat,[on_face(x,y,off) for x,y in xy],r,n,ref=Z,depth=.49)

for s in (-1,1):
    # Glazed oval eyes, set nearly flush at the edges, with a chestnut lower iris.
    xc,yc=.101*s,1.333
    def lens_eye(a,r,extra=0):
        return on_face(xc+.034*r*cos(a),yc+.044*r*sin(a),.004+.010*(1-r*r)+extra)
    rows=[[lens_eye(a,r) for a in angles(16)] for r in (1,.86,.50,.18)]
    strip(OPEN,rows,pupil,caps=False)
    relief(OPEN,pupil,rows[-1])
    strip(OPEN,[[lens_eye(a,r,.0010) for a in np.linspace(1.17*pi,1.83*pi,10)]
                for r in (.925,.68)],iris,loop=False)
    for dx,dy,r in [(-.010,.017,.010),(.013,-.012,.0046)]:
        x,y=xc+dx,yc+dy
        oval(OPEN,light,on_face(x,y,.0128),(r,r,r*.53),9,4)
    for node,h in ((OPEN,1.435),(HAPPY,1.435),(CLOSED,1.433)):
        coords=[(s*(.103+.049*k),h+.008*(1-k*k)-.004*k) for k in np.linspace(-1,1,7)]
        mark(node,ink,coords,[.003,.006,.0075,.0077,.0069,.005,.0015],.006)
    for node,offset,h in ((HAPPY,.030,1.318),(CLOSED,-.013,1.331)):
        path=[(xc+.045*k,h+offset*(1-k*k)) for k in np.linspace(-1,1,9)]
        mark(node,ink,path,[.002,.005,.006,.0067,.007,.0067,.006,.005,.002],.006,5)
mark(SMILE,ink,[(.047*t,1.224+.014*t*t) for t in np.linspace(-1,1,9)],
     [.001,.0038]+[.0047]*5+[.0038,.001],.005,5)

# Inlaid tooth and tongue share the curvature of the mouth rather than
# occupying the same surface as one another.
def smile_panel(mat,w,lo,hi,offset):
    rows=[]
    for f in ([0.,.333,.666,1.] if mat in [ink,mouth] else [0.,1.]):
        rows.append([on_face(w*t,mix(lo(t),hi(t),f),offset) for t in np.linspace(-1,1,11)])
    strip(LAUGH,rows,mat,loop=False)
smile_panel(ink,.057,lambda t:1.180+.058*t*t,lambda t:1.244+.001*t*t,.004)
smile_panel(mouth,.050,lambda t:1.186+.051*t*t,lambda t:1.239+.001*t*t,.0065)
smile_panel(tongue,.039,lambda t:1.187+.030*t*t,lambda t:1.216+.002*t*t,.009)
smile_panel(tooth,.046,lambda t:1.229+.003*t*t,lambda t:1.239+.001*t*t,.010)
oo=[[on_face(.022*r*cos(t),1.219+.027*r*sin(t),.004+.005*(1-r*r)) for t in angles(14)] for r in (1.,.79,.3)]
strip(OHH,oo,[ink,mouth],caps=False)
relief(OHH,mouth,oo[-1])
mark(OHH,tongue,[(-.010,1.207),(0,1.209),(.010,1.207)],[.002,.005,.002],.0105)


# Set-in jumper, split muff pocket, rolled hem. Varying the belly size and
# shifting the folds keeps the cut of the cloth loose even in the seated pose.
jumper=[(.625,.159,.125,0,-.022),(.647,.195,.148,0,-.011),
        (.684,.211,.167,0,.002),(.705,.221,.174,0,.003),
        (.734,.224,.177,0,.003),(.766,.218,.168,0,.002),
        (.822,.214,.172,0,.000),(.923,.213,.162,0,-.003),
        (1.016,.223,.150,0,-.012),(1.070,.220,.136,0,-.014),
        (1.105,.181,.123,0,-.013),(1.131,.118,.091,0,0)]
def drape(p,t,i):
    amount=[0,0,0,.4,1,1,.8,.38,.14,0,0,0][i]
    return p+V((.005*sin(3*t+i),.010*sin(3*t+i*.58),.005*sin(4*t+i)))*amount*abs(sin(t))
lathe(TORSO,[rib,rib,tape]+[hoodie]*8,20,jumper,warp=drape,tile=(6,2))
def chest(x,y):
    def at(k):
        return k[4]+k[2]*sqrt(max(0,1-(x/k[1])**2))
    for a,b in zip(jumper,jumper[1:]):
        if y<=b[0]:
            return mix(at(a),at(b),(y-a[0])/(b[0]-a[0]))
    return .09
def across_chest(x,y,d=.004):
    return (x,y,chest(x,y)+d)
for s in (-1,1):
    pocket=[]
    seam=[]
    for j,(h,w,d) in enumerate([(.716,.159,.001),(.726,.166,.012),(.762,.161,.017),
                                 (.790,.137,.018),(.829,.115,.014),(.842,.106,.010),(.848,.099,0)]):
        row=[]
        for k in range(7):
            f=k/6
            x=s*mix(.013,w,f)
            y=h-.011*f*f
            row.append(across_chest(x,y,.003+d*(.4+.6*sin(pi*f)) if k<6 else -.007))
        pocket.append(row)
        seam.append(across_chest(s*(w-.011),h-.009,d*.56+.004))
    strip(TORSO,pocket,hoodie,loop=False,flip=s<0,tile=(.9,.68))
    sweep(TORSO,rib,seam[2:],.0052,5,ref=Z,tile=(.33,1))
# Rib neck and inner tee
lathe(TORSO,skin,12,[(1.074,.081,.073),(1.20,.091,.081)],z=.008)
lathe(TORSO,[tee,tee,rib,rib],16,[(.966,.093,.062),(1.012,.135,.086),
       (1.076,.126,.077),(1.091,.115,.066),(1.104,.089,.039)],z=.086,caps=False)
# The hood forms a cowl behind the neck, then descends in two rolled lapels.
def collar(p,t,i):
    f=max(0.,cos(t))
    return p-Y*((.146*f**3.4+.016*f)*[.68,.78,.90,1.,1.,1.,.95,.82,.73][i]) \
            +Z*(.03*max(-cos(t),0)**2*sin(i*.79))
lathe(TORSO,[hoodie,hoodie,rib,hoodie,hoodie,hoodie,tape,tee],32,
      [(1.030,.148,.138,0,-.040),(1.057,.231,.205,0,-.048),
       (1.100,.259,.219,0,-.038),(1.122,.249,.222,0,-.036),
       (1.148,.260,.225,0,-.032),(1.181,.237,.223,0,-.025),
       (1.194,.209,.195,0,-.012),(1.172,.161,.166,0,-.009),
       (1.114,.117,.137,0,-.008)],warp=collar,caps=False,tile=(6,1.55))
# A narrow self-coloured welt on the cowl follows the rolled edge all
# the way to the neckline. Use the original collar vertices as a pattern.
fold=[collar(V((.249*sin(t),1.122,.222*cos(t)-.036)),t,3)
      for t in [j*pi/16 for j in range(-7,8)]]
sweep(TORSO,tape,fold,.0027,4,ref=Z,caps=False)
# Placket and individual opposing zipper teeth.
heights=[.682,.705,.734,.766,.822,.923,.957,.965]
def zipper_line(y):
    return max(chest(0,y)+.005,.19-max(.98-y,0)*.56)
strip(TORSO,[[V((x,h,zipper_line(h)+d)) for x,d in
              ((-.012,-.010),(-.012,0),(.012,0),(.012,-.010))] for h in heights],tape,caps=True)
strip(TORSO,[[V((x,h,zipper_line(h)+.002)) for x in (-.004,.004)] for h in heights],
      zipper,loop=False)
for i,h in enumerate(np.arange(.684,.951,.0105)):
    for side in (-1,1):
        y=h+side*.0023
        relief(TORSO,silver,[(side*x,y+t,zipper_line(y+t)+.003) for x,t in
               [(-.0007,.001),(.0064,0),(.0064,.0045),(-.0007,.005)]],flip=side<0)
lathe(TORSO,silver,8,[(.942,.010,.008),(.957,.016,.011),(.972,.014,.008)],z=.186)
sweep(TORSO,silver,[(.010*cos(t),.935+.019*sin(t),.201-.012*sin(t)) for t in angles(10)],.0037,5,ref=Z,closed=True)
for s in (-1,1):
    a=V((s*.082,1.037,.185))
    sweep(TORSO,zipper,[a+V((.012*cos(t),.012*sin(t),-s*.0038*cos(t))) for t in angles(10)],.0031,5,ref=Z,closed=True)
    tip=V((s*.088,.878 if s==1 else .890,.173))
    sweep(TORSO,cord,[a-Z*.008,a+Z*.010,(s*.084,1.022,.194),
          (s*.085,.993,.187),(s*.086,.942,.178),tip],.0055,7,ref=X)
    oval(TORSO,cord,tip,(.010,.010,.010),8,4)
    # Crimped metal aglet, recessed collar and a rolled end stop.
    sweep(TORSO,[zipper,silver,zipper,silver],
          [tip-Y*d for d in (.005,.01,.024,.026,.029)],
          [.0061,.0068,.0058,.0063,.0049],7,ref=X)


# Arm sections overlap only at the ball of the elbow. Each open palm has its
# own thumb, palm pad and four curled fingers, broadest at the first knuckle.
arms={}
for s,letter in ((1,'L'),(-1,'R')):
    shoulder=V((s*.21,1.07,.02))
    elbow=V((s*.282,.900,.132))
    forward=V((s*.018,.276,.961)).normalized()
    across=Y.cross(forward).normalized()
    up=forward.cross(across)
    hand=elbow+.286*forward
    arms[s]=(letter,shoulder,elbow,forward,across,up)
    upper=Part('Arm'+letter,shoulder,BODY)
    lower=Part('Forearm'+letter,elbow,upper)
    if s<0:
        Part('CardAnchor',elbow+V((-.005,.120,.263)),lower)
    def sleeve(part,start,direction,axis,profile,material):
        a=(axis-direction*axis.dot(direction)).normalized()
        b=a.cross(direction)
        rows=[]
        for i,(d,r,fold) in enumerate(profile):
            ring=[]
            for t in angles(12):
                depth=d+fold*(.014*sin(2*t+s*i*.31)+.009*sin(3*t+i))
                width=r+fold*(.006*cos(t*3+i*.46))
                ring.append(start+depth*direction+width*(a*sin(t)+b*cos(t)))
            rows.append(ring)
        strip(part,rows,material,tile=(3,1.35),caps=False)
    sleeve(upper,shoulder,(elbow-shoulder).normalized(),X,
      [(-.068,.037,0),(-.044,.077,0),(-.008,.099,0),(.047,.105,.25),
       (.101,.101,.46),(.145,.096,.75),(.160,.104,.95),(.180,.083,1.),
       (.197,.100,.58),(.230,.095,.4),(.267,.078,0),(.293,.049,0),
       (.302,.022,0)],hoodie)
    sleeve(lower,elbow,forward,across,
      [(-.078,.038,0),(-.049,.080,0),(.001,.099,.1),(.048,.101,.71),
       (.073,.096,1),(.092,.082,1),(.113,.099,1),(.155,.088,.96),
       (.168,.091,.5),(.184,.080,.3),(.192,.066,0)],hoodie)
    sleeve(lower,elbow,forward,across,
      [(.178,.069,0),(.189,.074,0),(.229,.065,0),(.234,.059,0),(.230,.041,0)],rib)
    def palm(x,y,z):
        return hand+s*x*across+y*up+z*forward
    pad=[]
    for z,w,h,dy in [(-.080,.047,.046,0),(-.046,.053,.044,0),(-.010,.068,.041,-.002),
                      (.021,.067,.035,-.004),(.048,.059,.026,-.004),(.052,.041,.017,0)]:
        pad.append([palm(w*sin(t),dy+h*cos(t),z) for t in angles(12)])
    strip(lower,pad,skin,flip=s>0)
    for j,(x,d) in enumerate([(-.047,.085),(-.017,.101),(.014,.109),(.044,.102)]):
        pts=[palm(x*.89,-.006,.024),palm(x*1.03,-.010,.050),palm(x*1.12,.000,d-.022),
             palm(x*1.145,.013,d-.008),palm(x*1.15,.021,d+.001)]
        sweep(lower,skin,pts,[.021,.019,.017,.015,.005],7,ref=across)
    sweep(lower,skin,[palm(.032,0,-.038),palm(.053,.008,-.020),palm(.072,.020,.006),
                       palm(.083,.037,.023),palm(.085,.044,.033),palm(.085,.048,.040)],
          [.027,.032,.026,.022,.017,.008],6,ref=across)


# Relaxed pants, bent on an arc around the knee, and low canvas high-tops.
# Projected centre of the foremost knee + shell stays just shy of +.26.
for s in (-1,1):
    def leg(p,t,i):
        wave=(.007*sin(3*t+i*.61)+.005*cos(2*t-i*.45)) if 1<i<9 else 0
        return p+V((s*(.139-.027*max(0,min(1,(i-3)/10))),wave,0))
    lathe(TORSO,jeans,10,
          [(.124,.074,.071,0,.135),(.149,.087,.081,0,.132),
           (.182,.089,.082,0,.134),(.201,.102,.094,0,.135),
           (.224,.101,.091,0,.132),(.243,.093,.085,0,.131),
           (.275,.103,.095,0,.130),(.351,.097,.092,0,.129),
           (.437,.107,.102,0,.136),(.481,.109,.109,0,.143),
           (.517,.111,.115,0,.142),(.548,.115,.174,0,.081),
           (.553,.118,.204,0,.047),(.571,.120,.216,0,.024),(.601,.122,.220,0,.015),
           (.647,.118,.205,0,.012),(.679,.106,.181,0,.002),(.704,.084,.130,0,.000)],warp=leg,caps=False)
    axis=V((s*.166,0,.986)).normalized()
    right=Y.cross(axis)
    origin=V((s*.14,0,.135))
    def shoe(x,y,z):
        return origin+right*x+Y*y+axis*z
    def rubber(p,t,i):
        return shoe(p.x,p.y,p.z)
    lathe(TORSO,[sole,sole,canvas,sole,sole],12,
          [(0,.086,.144,0,.045),(.007,.094,.152,0,.045),
           (.027,.096,.154,0,.045),(.032,.096,.154,0,.045),
           (.046,.095,.153,0,.045),(.051,.093,.151,0,.045)],
          powr=.77,warp=rubber)
    # The canvas and rubber upper share a continuous curved toe seam.
    def vamp(p,t,i):
        if i==2:
            f=max(0,cos(t))
            p+=V((0,.009*(2*f-1),-.025*(1-f)))
        return rubber(p,t,i)
    start=len(TORSO.data)
    lathe(TORSO,canvas,16,
          [(.046,.088,.145,0,.045),(.079,.091,.147,0,.043),
           (.102,.086,.119,0,.031),(.134,.086,.100,0,.012),
           (.156,.089,.095,0,0),(.170,.092,.091,0,-.002),
           (.179,.084,.086,0,-.002)],powr=.82,warp=vamp)
    for i in (0,1):
        for j in range(-3,3):
            index=start+i*16+(j%16)
            _,smooth,uv=TORSO.data[index]
            TORSO.data[index]=TORSO.slots.index(sole),smooth,uv
    for i in range(3):
        for j in (-1,1):
            line=[]
            for f in np.linspace(-1,1,4):
                y=.122+.014*i+.008*f
                depth=np.interp(y,[.111,.134,.156,.17],[.15,.112,.095,.089])
                line.append(shoe(j*.051*f,y,depth+.008+.0025*j-.025*f*f))
            sweep(TORSO,cord,line,.005,3,ref=Y,caps=False)
    for j in (-1,1):
        sweep(TORSO,sole,[shoe(j*.083,.078,.057),shoe(j*.089,.082,.006),
               shoe(j*.081,.108,-.041),shoe(j*.053,.122,-.070)],.003,4,ref=Y)


# The joinery belongs to one stationary node. Turned feet have a slight rake,
# and the brass crest on the reverse echoes the celestial backs of the cards.
for s in (-1,1):
    for d in (-1,1):
        def foot(p,t,i):
            return p+V((s*(.266-.065*p.y),0,-.092+d*(.190-.048*p.y)))
        lathe(CHAIR,[wood,gold,gold,wood,wood,wood,wood,gold,wood,wood],7,
              [(0,.022,.022),(.012,.027,.027),(.031,.027,.027),(.038,.023,.023),
              (.076,.021,.021),(.296,.030,.030),(.329,.039,.039),(.347,.036,.036),
              (.356,.036,.036),(.37,.031,.031),(.455,.044,.044)],warp=foot,
              tile=(1.5,2.6))
    sweep(CHAIR,wood,[(s*.247,.187,-.279),(s*.247,.187,.092)],.017,8,ref=X,caps=False)
    lathe(CHAIR,[wood,wood,wood,wood,wood,gold,wood,wood,gold,wood],9,
          [(.435,.042,.043),(.58,.039,.04),(.671,.034,.032),(.869,.032,.036),
           (.959,.045,.047),(.99,.038,.040),(1.001,.038,.04),(1.012,.029,.032),
           (1.04,.037,.038),(1.06,.026,.027),(1.071,.010,.010)],
          x=s*.258,warp=lambda p,t,i:p+Z*(-.274-.072*(p.y-.45)),tile=(1.5,3.))
sweep(CHAIR,wood,[(-.25,.185,-.125),(.25,.185,-.125)],.016,8,ref=Y,caps=False)
lathe(CHAIR,[wood,wood,wood,gold,wood,wood],20,
      [(.391,.271,.193),(.414,.287,.213),(.464,.288,.214),(.471,.303,.228),
       (.478,.303,.228),(.489,.309,.232),(.499,.293,.216)],
      powr=.36,z=-.091,tile=(3,1))
lathe(CHAIR,[velvet,velvet,welt,velvet,velvet,velvet],20,
      [(.486,.265,.198),(.502,.291,.213),(.518,.296,.216),(.523,.297,.216),
       (.542,.292,.212),(.556,.266,.193),(.56,.212,.160)],powr=.43,z=-.077)
# Upholstered back, low arched crest rail and inset walnut rosette field.
def crest(p,t,i):
    p.x*=abs(sin(t))**.51
    return p+Y*(.074*(max(0,1-(p.x/.271)**2))**1.8)
lathe(CHAIR,wood,20,[(.62,.238,.026),(.632,.264,.035),(.972,.268,.035),
       (1.008,.271,.046),(1.032,.269,.045),(1.046,.259,.028)],
      z=-.309,powr=.37,warp=crest,caps='arched',tile=(4,2))
lathe(CHAIR,velvet,16,[(.644,.204,.021),(.671,.236,.039),(.963,.235,.040),
       (.993,.227,.035),(1.003,.197,.022)],z=-.271,powr=.50,warp=crest,caps='arched')
def medallion(t,r):
    x=.224*power(cos(t),.62)*r
    y=.810+.162*power(sin(t),.62)*r+.067*(1-(x/.246)**2)**2
    return V((x,y,-.348+.003*(x/.224)**4))
sweep(CHAIR,gold,[medallion(t,1) for t in angles(28)],.0034,4,ref=Z,closed=True)
def star(x,y,r):
    c=V((x,y,-.362))
    pts=[]
    for j,t in enumerate(angles(16)):
        length = r*(.26 if j%2 else (.59 if j%4 else 1.))
        pts.append(V((x+sin(t)*length,y+cos(t)*length,-.350)))
    for i in range(16):
        relief(CHAIR,gold,[c,pts[i-1],pts[i]])
star(0,.873,.098)
for s in (-1,1):
    star(s*.157,.842,.030)
    sweep(CHAIR,gold,[(.112*cos(t),.873+.112*sin(t),-.349)
            for t in np.linspace(.09*pi+s*pi/2,.91*pi+s*pi/2,15)],.0027,4,ref=Z)
    for a in (-.67,.67):
        oval(CHAIR,gold,(s*.157,.842+.099*a,-.349),(.007,.007,.004),6,3)

for part in parts.values():
    part.finish()
print('Total triangles:',sum(len(f)-2 for part in parts.values() for f in part.polys),flush=True)


# Core glTF has no default per-node hide bit. Park inactive shapes at a tiny
# non-singular scale *inside* the cranium. Set scale to one on activation.
# The blend keeps ordinary viewport / render visibility and unit transforms.
switches=(OPEN,HAPPY,CLOSED,SMILE,LAUGH,OHH)
for item in switches:
    obj=item.obj
    obj['defaultVisible']=item in (OPEN,LAUGH)
    obj['expressionGroup']='eyes' if item in switches[:3] else 'mouth'
    obj.hide_render=obj.hide_viewport=not obj['defaultVisible']
for a in bpy.context.screen.areas:
    if a.type=='VIEW_3D':
        sp=a.spaces.active
        sp.overlay.show_overlays=False
        sp.shading.color_type='MATERIAL'
        sp.region_3d.view_distance=2.69
        sp.region_3d.view_location=bvec((0,.85,0))
        sp.region_3d.view_rotation=Quaternion(Z,.28) @ Quaternion(X,1.44)
bpy.context.view_layer.update()
if not DRAFT:
    bpy.ops.wm.save_as_mainfile(filepath=str(HERE/'tarot-master.blend'),compress=True)

for item in switches:
    ob=item.obj
    ob.hide_render=ob.hide_viewport=False
    if not ob['defaultVisible']:
        ob.scale=(.0001,)*3
bpy.context.view_layer.update()
bpy.ops.export_scene.gltf(filepath=str(GLB),export_format='GLB',export_yup=True,
    export_animations=False,export_skins=False,export_morph=False,
    export_cameras=False,export_lights=False,export_extras=True,
    export_draco_mesh_compression_enable=False,export_materials='EXPORT',
    export_image_format='AUTO',export_vertex_color='NONE')

# First inspect the binary's JSON and index counts, then check the evaluated
# geometry in a brand-new factory scene. All render tests use this round trip.
raw=GLB.read_bytes()
assert struct.unpack_from('<4sII',raw)==(b'glTF',2,len(raw))
doc=json.loads(raw[20:20+struct.unpack_from('<I',raw,12)[0]])
assert not doc.get('extensionsRequired') and not doc.get('skins')
assert 'KHR_draco_mesh_compression' not in doc.get('extensionsUsed',[])
assert all('bufferView' in image for image in doc['images'])
triangles=0
for mesh in doc['meshes']:
    for prim in mesh['primitives']:
        assert prim.get('mode',4)==4
        triangles+=doc['accessors'][prim['indices']]['count']//3
print('GLB',len(raw),'bytes,',triangles,'triangles',flush=True)
assert 0<triangles<=15000 and len(raw)<=900000
assert {n['name'] for n in doc['nodes']}==set(parts)
def xyz(v):
    return [round(float(c),6)+0.0 for c in v]
parents={j:n['name'] for n in doc['nodes'] for j in n.get('children',[])}
names={}
for i,node in enumerate(doc['nodes']):
    name=node['name']
    part=parts[name]
    pos=V(node.get('translation',[0,0,0]))
    assert parents.get(i)==(part.parent.label if part.parent else None)
    assert (pos-(part.origin-(part.parent.origin if part.parent else ZERO))).length < 1e-6
    assert 'rotation' not in node and 'matrix' not in node
    info={'parent':parents.get(i),'localPivot':xyz(pos),'worldPivot':xyz(part.origin)}
    if part in switches:
        info['defaultVisible']=node['extras']['defaultVisible']
        info['localScale']=xyz(node.get('scale',[1]*3))
    names[name]=info
bpy.ops.wm.read_factory_settings(use_empty=True)
bpy.ops.import_scene.gltf(filepath=str(GLB))
bpy.context.view_layer.update()
scene=bpy.context.scene
objects={o.name:o for o in scene.objects}
assert set(objects)==set(names)
points={}
for name,o in objects.items():
    assert (o.matrix_world.translation-bvec(parts[name].origin)).length<1e-6,name
    if o.type!='MESH':
        continue
    vs=np.array([BASIS.transposed() @ (o.matrix_world @ p.co) for p in o.data.vertices])
    assert all(f.area>1e-10 for f in o.data.polygons),name
    points[name]=vs
    names[name]['triangles']=sum(len(f.vertices)-2 for f in o.data.polygons)
assert sum(item.get('triangles',0) for item in names.values())==triangles
cloud=np.concatenate(list(points.values()))
lo,hi=cloud.min(0),cloud.max(0)
print('Round-trip Y-up bounds:',xyz(lo),xyz(hi),flush=True)
assert abs(lo[1])<.00001 and abs(hi[1]-1.620)<.00001
assert abs(points['Master_Chair'][:,1].max()-1.12)<1e-5
assert (points['Master_EyesOpen'][:,2]>.10).all()
assert (points['Master_MouthOpen'][:,2]>.1).all()
assert all(img.size[0]<=512 and img.size[1]<=512 for img in bpy.data.images)
torso=points['Master_Torso']
knee=torso[(torso[:,1]>.42)&(torso[:,1]<.62)]
assert knee[:,2].max()<=.26
manifest={
    'asset':GLB.name,'units':'m','up':'+Y','forward':'+Z',
    'triangles':triangles,'bytes':len(raw),'boundingBox':{'min':xyz(lo),'max':xyz(hi)},
    'nodes':names,
    'expressions':{
        'default':[OPEN.label,LAUGH.label],
        'usage':'For each expression mesh set scale.setScalar(1) once, then set visible=true on one eyes and one mouth node. Inactive variants ship at scale 0.0001 inside the head.',
    },
    'verification':{'blender':bpy.app.version_string,'reimported':True,
                    'seatTop':.56,'kneeMaxZ':round(float(knee[:,2].max()),6)}
}
def save_manifest():
    (HERE/'master-manifest.json').write_text(json.dumps(manifest,indent=2)+'\n')


def rotate_node(name,rotation):
    ob=objects[name]
    ob.rotation_mode='QUATERNION'
    ob.rotation_quaternion=(BASIS @ rotation @ BASIS.transposed()).to_quaternion()

def frame(forward,normal):
    z=forward.normalized()
    x=normal.cross(z).normalized()
    return Matrix((x,z.cross(x),z)).transposed()

def pose(which):
    eyes,mouth_mesh={'greet':(HAPPY,LAUGH),'guide':(OPEN,SMILE),
                     'divine':(CLOSED,SMILE),'rest':(OPEN,LAUGH)}[which]
    for item in switches:
        obj=objects[item.label]
        obj.scale=(1,1,1)
        obj.hide_render=item not in (eyes,mouth_mesh)
    head_angle={'rest':(0,0,0),'greet':(-3,-4,7),'guide':(2,4,-3),
                'divine':(11,0,0)}[which]
    nod,pan,tilt=map(radians,head_angle)
    rotate_node(HEAD.label,Matrix.Rotation(pan,3,'Y') @ Matrix.Rotation(tilt,3,'Z') @ Matrix.Rotation(nod,3,'X'))
    for s,(letter,shoulder,elbow,forward,across,up) in arms.items():
        bone=elbow-shoulder
        target,aim,normal=bone,forward,up
        if which=='greet' and s<0:
            target=V((-.170,-.109,.100))
            aim=V((-.165,.968,.183))
            normal=V((.24,0,1.))
        if which=='guide':
            aim=V((s*.072,.36,.94))
            normal=V((-s*.17,1.,.14))
        if which=='divine':
            target=V((s*.048,-.20,.104))
            aim=V((-s*.605,.38,.691))
            normal=V((-s,.24,-.63))
        swing=bone.rotation_difference(target).to_matrix()
        bent=frame(aim,normal) @ frame(forward,up).transposed()
        rotate_node('Master_Arm'+letter,swing)
        rotate_node('Master_Forearm'+letter,swing.transposed() @ bent)
    bpy.context.view_layer.update()

# Temporary studio. Rotate the rig including its environment as one around the
# still model. The stage, lighting and poses never enter either deliverable.
def studio():
    scene.render.engine='CYCLES'
    scene.cycles.samples=5 if DRAFT else 36
    scene.cycles.use_denoising=True
    scene.cycles.max_bounces=5
    scene.cycles.diffuse_bounces=2
    scene.cycles.adaptive_threshold=.045 if DRAFT else .022
    prefs=bpy.context.preferences.addons['cycles'].preferences
    if sys.platform=='darwin' and not DRAFT:
        prefs.compute_device_type='METAL'
        prefs.refresh_devices()
        for device in prefs.devices:
            device.use=device.type=='METAL'
        if any(d.use for d in prefs.devices):
            scene.cycles.device='GPU'
    scene.render.image_settings.file_format='PNG'
    scene.render.image_settings.color_mode='RGB'
    scene.render.resolution_percentage=100
    scene.view_settings.view_transform='AgX'
    scene.view_settings.look='AgX - Medium High Contrast'
    scene.world=bpy.data.worlds.new('Studio')
    scene.world.color=(.145,.125,.11)
    rig=bpy.data.objects.new('Turntable',None)
    scene.collection.objects.link(rig)
    cam=bpy.data.cameras.new('Portrait')
    scene.camera=bpy.data.objects.new('Portrait',cam)
    scene.collection.objects.link(scene.camera)
    scene.camera.parent=rig
    cam.type='ORTHO'
    def area(name,loc,target,power,color,size):
        l=bpy.data.lights.new(name,'AREA')
        l.energy,l.color,l.shape,l.size=power,color,'DISK',size
        ob=bpy.data.objects.new(name,l)
        scene.collection.objects.link(ob)
        ob.parent=rig
        ob.location=bvec(loc)
        ob.rotation_euler=(bvec(target)-ob.location).to_track_quat('-Z','Y').to_euler()
    area('Lamp',(-1.6,2.65,2.25),(0,1.0,0),110,(1.,.77,.61),1.65)
    area('Window',(1.85,1.9,1.55),(0,1.1,0),43,(.62,.74,1.),1.9)
    area('Amber edge',(1.13,2.26,-1.35),(0,1.06,0),182,(1.,.52,.23),1.15)
    area('Bounce',(-.05,.87,1.42),(0,1.27,0),8,(1.,.79,.63),1.32)
    area('Silk',(-1.12,2.45,-.65),(0,1.,0),62,(1.,.85,.65),1.5)
    area('Backdrop',(-.38,.95,-1.56),(0,.88,-2.3),44,(1.,.48,.20),1.02)
    plinth=pigment('Stage','382520',.87,spec=.13)
    edge=[(-5.,0.),(1.05,0.)]+[(1.05+1.15*sin(a),1.15-1.15*cos(a)) for a in np.linspace(0,pi/2,32)[1:]]+[(2.2,6.)]
    geo=bpy.data.meshes.new('Cove')
    geo.from_pydata([(x,y,h-.0004) for y,h in edge for x in (-5.,5.)],[],
                    [(i,i+1,i+3,i+2) for i in range(0,2*len(edge)-2,2)])
    geo.materials.append(plinth)
    for poly in geo.polygons:
        poly.use_smooth=True
    cove=bpy.data.objects.new('Cove',geo)
    scene.collection.objects.link(cove)
    cove.parent=rig
    return rig

def sheet(file,views,w,h):
    # Read each film plate back as display pixels so the final PNG has one
    # AgX transform. Intermediate plates reuse the destination path.
    dest=PHOTOS/file
    scene.render.resolution_x=w
    scene.render.resolution_y=h
    panel=[]
    for azimuth,elevation,center,span,which in views:
        pose(which)
        rig.rotation_euler.z=radians(azimuth)
        cam=scene.camera
        cam.data.ortho_scale=span
        target=bvec(center)
        cam.location=target+bvec((0,5*sin(radians(elevation)),5*cos(radians(elevation))))
        cam.rotation_euler=(target-cam.location).to_track_quat('-Z','Y').to_euler()
        scene.render.filepath=str(dest)
        bpy.ops.render.render(write_still=True)
        tile=bpy.data.images.load(str(dest),check_existing=False)
        pixels=np.empty(w*h*4,np.float32)
        tile.pixels.foreach_get(pixels)
        panel.append(pixels.reshape((h,w,4)))
        bpy.data.images.remove(tile)
    gutter=2 if DRAFT else 4
    width=len(views)*w+(len(views)-1)*gutter
    film=np.ones((h,width,4),np.float32)
    film[:,:,:3]=rgb('4b2f24')
    for i,p in enumerate(panel):
        film[:,i*(w+gutter):i*(w+gutter)+w,:]=p
    composite=bpy.data.images.new('Contact sheet',width,h,alpha=False)
    composite.pixels.foreach_set(film.ravel())
    composite.update()
    composite.filepath_raw=str(dest)
    composite.file_format='PNG'
    composite.save()
    bpy.data.images.remove(composite)
    print('Complete:',dest,flush=True)

def xyz_quat(ob):
    q=(BASIS.transposed() @ ob.rotation_quaternion.to_matrix() @ BASIS).to_quaternion()
    return xyz((q.x,q.y,q.z,q.w))

# Verify the working (unit-scale) facial surfaces against the actual GLB
# triangulation. This also covers the O mouth, outside the three portrait poses.
def surface(name,materials=None):
    ob=objects[name]
    vs=[ob.matrix_world @ v.co for v in ob.data.vertices]
    faces=[f.vertices[:] for f in ob.data.polygons
           if not materials or ob.data.materials[f.material_index].name in materials]
    return BVHTree.FromPolygons(vs,faces,all_triangles=True)

def verify_clearances():
    pose('rest')
    face=surface(HEAD.label,{'Mat_Skin','Mat_GlassesFrame','Mat_ClearLens','Mat_Hair'})
    for item in switches:
        assert not face.overlap(surface(item.label)),item.label
    chair=surface(CHAIR.label)
    assert abs(chair.ray_cast(bvec((0,.61,0)),bvec((0,-1,0)))[0].z-.56)<.00001
    assert abs(points[TORSO.label][:,1].min())<.00001
    assert abs(points[CHAIR.label][:,1].min())<.00001
    # A circumscribed polygon conservatively contains the circular tabletop.
    # Use a solid test from below the sleeves to the highest rim point.
    n=128
    ring=[bvec((1.18*sin(t)/cos(pi/n),y,1.46+1.18*cos(t)/cos(pi/n)))
          for y in (.65,.845) for t in angles(n)]
    faces=[(j,(j+1)%n,(j+1)%n+n,j+n) for j in range(n)]
    table=BVHTree.FromPolygons(ring,faces+[list(range(n)),list(range(n,2*n))])
    for which in ('rest','greet','guide','divine'):
        pose(which)
        if which!='rest':
            manifest.setdefault('poses',{})[which]={
                name:xyz_quat(ob) for name,ob in objects.items()
                if name.startswith(('Master_Arm','Master_Forearm','Master_Head'))}
            manifest['expressions'][which]=[item.label for item in switches if not objects[item.label].hide_render]
        for limb in ('ArmR','ForearmR','ArmL','ForearmL'):
            assert not table.overlap(surface('Master_'+limb)), (which,limb)
    manifest['poseFormat']='Local glTF rotation quaternions [x, y, z, w]. Set expressions separately.'
    manifest['verification'].update({
        'allExpressionsClearSkinHairAndGlasses':True,'armTableIntersections':0,
        'checkedPoses':['rest','greet','guide','divine'],
        'table':{'worldZ':0,'masterWorldZ':-1.46,'radius':1.18,'rimY':.845}})
    print("Verified eye and mouth clearance, floor, seat and all four poses.",flush=True)
    save_manifest()

verify_clearances()
if not CHECK:
    rig=studio()
    sheet('turnaround.png',[(angle,6,(-.066 if angle==38 else -.064 if angle==90 else 0,.821,.034),1.844,'rest') for angle in (0,38,90,180)],
          *((444,684) if DRAFT else (888,1368)))
    sheet('expressions.png',[(0,3,(-.052,1.204,.095),1.041,'greet'),
                              (7,6,(-.032,1.199,.123),1.041,'guide'),
                              (-12,5,(-.025,1.202,.110),1.041,'divine')],
          *((584,594) if DRAFT else (1150,1166)))



"""Mjere i konture za Golf 5, Karoq i Superb. Pokretanje: python tools/cars.py [golf5|karoq|superb]"""
import sys, os
from shape import *
OUT = os.path.join(os.path.dirname(os.path.abspath(__file__)), '..')


def make_field(c):
    f = {k: P(v) for k, v in c.items() if isinstance(v, list) and v and isinstance(v[0], (tuple, list)) and k not in ('wx',)}
    W, R, Ra = c['W'], c['R'], c['Ra']
    def field(x, y, z):
        a = np.abs(z); plan = f['plan'](x); sec = f['sec'](y)
        flare = sum(np.exp(-((np.hypot(x - w, y - R) - Ra - .015) / .05) ** 2) * (y > R - .2) for w in c['wx']) * c['flare']
        cl = c.get('crease'); sh = 0
        if cl: yy = y - f['crease'](x); sh = cl_amp(yy, c['camp'])
        side = a - (W * plan * sec + flare + sh)
        front = (f['nose'](y) + f['nplan'](a)) - x; rear = x - (f['tail'](y) - f['tplan'](a)); bot = f['bot'](x) - y
        hood = (y - (f['hood'](x) - f['hcrown'](a) * (1 - .85 * step(1.0, 1.45, x)) - c.get('hstep', .01) * step(-.015, .015, a - f['hline'](x)))) * .96
        low = smax(smax(smax(side, front, c['kf']), rear, c['kr']), smax(hood, -9, .001), c['kh']); low = smax(low, bot, .05)
        yb = c['ybelt']; gs = (a - (f['gw'](x) - np.maximum(y - yb, 0) * c['lean'] - .03 * np.maximum(y - yb - .2, 0) ** 2)) * .92
        w0, w1 = c['ws']; dx, dy = w1[0] - w0[0], w1[1] - w0[1]; L = np.hypot(dx, dy); t = np.clip((y - w0[1]) / dy, -.5, 1.4)
        ws = ((y - w0[1]) * dx - (x - f['wplan'](a) * (1 - .45 * t) - w0[0]) * dy) / L - .016 * 4 * t * (1 - t) * (t > 0) * (t < 1)
        roof = (y - (f['roof'](x) - f['rcrown'](a))) * .98; rg = (x - (f['rglass'](y) - f['rplan'](a))) * .95
        gr = np.maximum(smax(smax(smax(ws, roof, .10), gs, c['kp']), rg, c['krg']), yb - .12 - y)
        b = smin(low, gr, c.get('kb', .045))
        for w in c['wx']: b = smax(b, -np.maximum(np.hypot(x - w, y - R) - Ra, c['well'] - a), .006)
        return b
    return field


def cl_amp(d, a):
    """Blaga linija karaktera: prevoj ispod ramena."""
    return a * np.exp(-(np.sqrt(d * d + .0004) - .02) / np.where(d > 0, .06, .16) * .5 - (d / .2) ** 2)


def view(g, v, lo=None, hi=None, z0=.30):
    """Kontura u pogledu: f/r = (z,y), s = (x,y), t = (x,z)."""
    def d(x, y, z):
        a = np.abs(z)
        if v == 's': r = np.maximum(sd(g, x, y), z0 - a)
        elif v == 't': r = sd(g, x, a)
        else: r = sd(g, a, y)
        if lo is not None: r = np.maximum(r, lo - x)
        if hi is not None: r = np.maximum(r, x - hi)
        return r
    return d


class Car:
    def __init__(s, c):
        s.c, s.m = c, Model(); s.f = make_field(c); s.b = Body(s.f, ((-.03, .1, -.012), (c['L'] + .03, c['H'] + .03, c['W'] + .06)), .0095, c.get('target', 90000))
        s.b.V, s.b.F = split(s.b.V, s.b.F, -s.b.V[:, 2] + 1e-5)[0]
        for w in c['wx']:
            d = lambda x, y, z, w=w: np.maximum(np.hypot(x - w, y - c['R']) - c['Ra'] - .004, c['well'] - .02 - np.abs(z)); s.put('well', s.b.take(d))
        s.put('plastic', s.b.take(lambda x, y, z: y - P(c['bot'])(x) - .012))
    def put(s, mat, vf, dz=None, **k):
        V, F = vf
        if not len(F): return
        if dz is None and mat in KEEP: V, F = simp(V, F, KEEP[mat])
        n = s.b.normals(V)
        if dz is None: s.m.add(mat, V, F, n, **k)
        else:
            q = V - n * dz(V)[:, None]; g = vnorm(q, F); s.m.add(mat, q, F, g, **k)
    def region(s, mat, d, r=0, refine=1, **k):
        s.b.refine(d, .02, refine); vf = s.b.take(d); s.put(mat, vf, **k); return vf
    def recess(s, mat, d, depth, slope=1.5, keep=None, refine=1):
        """Udubljenje s kosim stranicama; keep = i poklopac (npr. staklo fara) na staroj površini."""
        s.b.refine(d, .03, refine); vf = s.b.take(d); V = vf[0]
        if keep: s.put(keep, vf)
        s.put(mat, vf, dz=lambda V: np.clip(-d(*V.T) * slope, 0, depth)); return vf
    def raised(s, mat, d, h, slope=1.2):
        s.b.refine(d, .02, 1); vf = s.b.take(d); s.put(mat, vf, dz=lambda V: -np.clip(-d(*V.T) * slope, 0, h))
    def gap(s, d, w=.0022):
        s.b.refine(d, .008, 1); V, F = s.b.V, s.b.F
        A, B = split(V, F, d(*V.T) - w); C, R = split(*A, d(*A[0].T) + w) if len(A[1]) else (A, A); s.put('gap', R)
        s.b.V = np.vstack([B[0], C[0]]); s.b.F = np.vstack([B[1], C[1] + len(B[0])]).astype(int)
    def reflector(s, z, y, r, depth=.0, n=None, back=.055, mat='chrome', face='bulb'):
        p, nn = s.b.hit('f', z, y); d = np.array([-1, 0, .12]); o = p + np.array([back, 0, 0])
        s.m.lathe(mat, [(0, -.045), (r * .35, -.042), (r * .7, -.028), (r * .94, -.004), (r, .004), (r * 1.06, .002), (r * 1.08, -.03)], o + d * .02, d, 32)
        s.m.ell(face, o + d * .0, (r * .22, r * .22, r * .22), 2)
    def wheel(s, spokes):
        c, R, m = s.c, s.c['R'], s.m; r = c['rim']; w = c['tyre'] / 2; k = dict(group='wheel', mirror=False)
        m.lathe('rubber', [(r * .98, -w * .8), (r * 1.02, -w), (R * .9, -w * 1.04), (R * .975, -w * .9), (R, -w * .72), (R, w * .72), (R * .975, w * .9), (R * .93, w * 1.02), (r * 1.13, w * 1.05), (r * 1.03, w * .98), (r * 1.0, w * .84)], (0, 0, 0), (0, 0, 1), 72, **k)
        for q in (-.42, 0, .42): m.lathe('gap', [(R * 1.0008, w * (q - .035)), (R * 1.0008, w * (q + .035))], (0, 0, 0), (0, 0, 1), 72, **k)
        m.lathe('alu', [(r * .93, -w * .8), (r * .9, w * .35), (r * .93, w * .72), (r * .985, w * .82), (r * 1.015, w * .93), (r * 1.03, w * .93), (r * 1.02, w * .8)], (0, 0, 0), (0, 0, 1), 72, **k)
        m.lathe('well', [(0, -w * .3), (r * .92, -w * .3)], (0, 0, 0), (0, 0, 1), 40, **k)
        m.lathe('disc', [(0, w * .02), (r * .3, w * .02), (r * .32, w * -.05), (r * .72, w * -.05), (r * .72, w * -.2)], (0, 0, 0), (0, 0, 1), 48, **k)
        a = np.linspace(.35, 1.35, 9); cal = poly([(r * .5 * np.cos(q), r * .5 * np.sin(q)) for q in a] + [(r * .82 * np.cos(q), r * .82 * np.sin(q)) for q in a[::-1]], .008); m.extrude('plastic', cal, (0, 0, -w * .15), (1, 0, 0), (0, 1, 0), w * .28, **k)
        ring = shapely.Point(0, 0).buffer(r * .97, 48).difference(shapely.Point(0, 0).buffer(r * .885, 48)); g = shapely.unary_union([ring, *spokes(r)]).buffer(-.006, 8).buffer(.012, 8).buffer(-.006, 8)
        holes = shapely.unary_union([shapely.Point(r * .235 * np.cos(q), r * .235 * np.sin(q)).buffer(.0085, 8) for q in np.arange(5) * 2 * np.pi / 5 + .3]); g = g.difference(holes); hub = c.get('dish', .02)
        X = np.arange(-r * 1.0, r * 1.0 + .003, .0031); xx, yy = np.meshgrid(X, X, indexing='ij'); D = sd(g, xx, yy)[:, :, None]; rr = np.hypot(xx, yy)[:, :, None]
        def fld(x, y, z): top = w * .86 - hub * np.clip(1 - rr / (r * .9), 0, 1) ** 1.2; return smax(smax(D, z - top, .012), top - .03 - z, .004)
        V, F = iso(fld, (-r, -r, -.01), (X[-1] - .0031 * .5, X[-1] - .0031 * .5, w * .95), .0031, c.get('rimtris', 7000)); m.add('alu', V, F, ang=32, **k)
        h = w * .86 - hub; m.lathe('black', [(r * .13, h - .006), (r * .128, h + .003), (r * .1, h + .006), (0, h + .007)], (0, 0, 0), (0, 0, 1), 28, **k)
        for q in np.arange(5) * 2 * np.pi / 5 + .3: m.lathe('disc', [(.0065, h - .015), (.0065, h - .004), (0, h - .003)], (r * .235 * np.cos(q), r * .235 * np.sin(q), 0), (0, 0, 1), 6, **k)
        return h + .0075
    def cabin(s, y0, seatx, roofy):
        """Jednostavna kabina koja se vidi kroz stakla."""
        c, m = s.c, s.m; b = lambda o, d, r=.05, mat='seat', rot=0, **k: _rbox(m, mat, o, d, r, rot, **k)
        xw = c['ws'][0][0]
        b((xw + .42, y0 - .10, .30), (.44, .24, .84), .07, 'plastic'); b((xw + .43, y0 + .04, .37), (.22, .07, .34), .03, 'plastic'); b((xw + .8, .52, 0), (1.0, .34, .2), .05, 'plastic', mirror=False)
        for x in seatx[:1]: b((x, .50, .36), (.52, .2, .5), .08); b((x + .32, .86, .36), (.16, .66, .48), .07, rot=-.22); b((x + .43, roofy - .33, .36), (.09, .19, .27), .045, rot=-.18)
        x = seatx[1]; b((x, .56, .32), (.5, .22, .72), .08); b((x + .32, .86, .32), (.16, .62, .70), .07, rot=-.25)
        for z in (.36, 0): b((x + .42, roofy - .40, z), (.09, .15, .26), .04, rot=-.2)
        a = np.linspace(0, 2 * np.pi, 33); o = np.array([seatx[0] - .33, y0 + .0, .37]); u, v = np.array([.42, .9, 0]), np.array([0, 0, 1.]); m.tube('plastic', [o + .185 * (np.cos(t) * u + np.sin(t) * v) for t in a], .014, 8, mirror=False); m.tube('plastic', [o - v * .18, o, o + v * .18], .016, 6, mirror=False); m.tube('plastic', [o + np.array([-.3, -.12, 0]), o], .03, 8, mirror=False); m.ell('plastic', o, (.03, .06, .07), 2, mirror=False)
        b((xw + .85, roofy - .17, 0), (.03, .07, .24), .02, 'plastic', mirror=False)
    def badge(s, v, z, y, r, vw=True):
        p, n = s.b.hit(v, z, y); n = np.array([n[0], n[1], 0]); n /= np.linalg.norm(n); U = np.cross([0, 1, 0], n); U /= np.linalg.norm(U); Vv = np.cross(n, U); m = s.m; k = dict(mirror=False)
        m.lathe('black', [(r * .95, -.01), (r * .95, .004), (0, .006)], p, n, 40, **k); m.lathe('chrome', [(r * 1.02, -.01), (r * 1.02, .006), (r * .97, .011), (r * .9, .011), (r * .86, .005)], p, n, 48, **k)
        if vw: m.extrude('chrome', VW(r * .87), p + n * .005, U, Vv, .006, **k)
        else: m.extrude('chrome', ARROW(r * .8), p + n * .005, U, Vv, .006, **k)
        return p, n
    def plate(s, v, y, w=.52, h=.112, frame=True):
        p, n = s.b.hit(v, 0, y); q, _ = s.b.hit(v, w * .46, y); n = np.array([n[0], n[1] * .6, 0]); n /= np.linalg.norm(n); U = np.cross([0, 1, 0], n); U /= np.linalg.norm(U); V = np.cross(n, U); o = p + n * .004
        s.m.extrude('plastic', poly([(-w / 2 - .008, -h / 2 - .01), (w / 2 + .008, -h / 2 - .01), (w / 2 + .008, h / 2 + .008), (-w / 2 - .008, h / 2 + .008)], .008), o - n * .03, U, V, .038, mirror=False); s.m.extrude('plate', poly([(-w / 2, -h / 2), (w / 2, -h / 2), (w / 2, h / 2), (-w / 2, h / 2)], .006), o + n * .006, U, V, .004, mirror=False)
    def word(s, t, v, z, y, h, tilt=True, mat='chrome'):
        p, n = s.b.hit(v, abs(z), y); q, _ = s.b.hit(v, abs(z) + .03, y); sg = np.sign(z) or 1; U = (q - p) * sg if v == 'f' else (p - q) * sg; U = np.array([U[0], 0, U[2]]) ; U = U / np.linalg.norm(U); p = p * [1, 1, sg]; q2, _ = s.b.hit(v, abs(z), y + .03); U = U * [1, 1, sg]; W = q2 * [1, 1, sg] - p; W /= np.linalg.norm(W)
        s.m.extrude(mat, text(t, h), p - np.cross(U, W) * .003, U, W, .007, mirror=False)
    def strip(s, mat, x0, x1, yf, h, t, n=26, inset=.004):
        """Letvica duž boka: zaobljen presjek koji prati karoseriju."""
        sec = [(-h / 2, -inset), (-h / 2 * .97, t * .55), (-h / 2 * .75, t), (h / 2 * .75, t), (h / 2 * .97, t * .55), (h / 2, -inset)]; V, F = [], []; X = np.concatenate([[x0], np.linspace(x0 + .006, x1 - .006, n), [x1]])
        for i, x in enumerate(X):
            e = .25 if i in (0, len(X) - 1) else 1; y = yf(x)
            for dy, dt in sec: p, nn = s.b.hit('s', x, y + dy); V.append(p + nn * (dt * e if dt > 0 else dt))
        k = len(sec)
        for i in range(len(X) - 1):
            for j in range(k - 1): a = i * k + j; F += [(a, a + 1, a + k), (a + 1, a + k + 1, a + k)]
        for b, sg in ((0, 1), ((len(X) - 1) * k, -1)):
            for j in range(1, k - 1): F.append((b, b + j + 1, b + j)[::sg])
        V, F = np.array(V), np.array(F); nn = np.cross(V[F[:, 1]] - V[F[:, 0]], V[F[:, 2]] - V[F[:, 0]]); F = F if nn[:, 2].sum() > 0 else F[:, ::-1]; s.m.add(mat, V, F, ang=50)
    def handle(s, x, y, L=.19):
        d = view(poly([(x - .045, y - .03), (x + .055, y - .03), (x + .055, y + .025), (x - .045, y + .025)], .025), 's'); s.recess('paint', d, .014, .8)
        pts = []
        for t in np.linspace(0, 1, 13): p, n = s.b.hit('s', x - L * .42 + t * L * 1.0, y + .003 * np.sin(np.pi * t)); pts.append(p + n * (-.004 + .030 * np.sin(np.pi * np.clip(t * 1.04, 0, 1)) ** .5))
        s.m.tube('paint', pts, .0115 + .003 * np.sin(np.pi * np.linspace(0, 1, 13)), 12)
    def mirror(s, x, y, size=(.085, .075, .115)):
        p, n = s.b.hit('s', x, y - .055); z = p[2]; o = np.array([x + .01, y, z + .135]); a, b, w = size
        f = lambda X, Y, Z: smax(smax(((np.abs((X - o[0] - .25 * (Z - o[2]))) / a) ** 2.4 + (np.abs(Y - o[1] - .06 * (Z - o[2])) / b) ** 2.8 + (np.abs(Z - o[2]) / w) ** 3) ** (1 / 2.6) * .08 - .08, (X - o[0] - .045 - .12 * (Z - o[2])), .012), -9, .001)
        V, F = iso(f, (o[0] - .16, y - .11, z), (o[0] + .16, y + .11, z + .29), .006, 2600); g = grad(f, V); low = V[:, 1] - (y - b * .52)
        A, B = split(V, F, low); X = lambda q: (q[0], q[1], grad(f, q[0]) / np.linalg.norm(grad(f, q[0]), axis=1, keepdims=True)); back = lambda q: q[:, 0] - (o[0] + .040 + .12 * (q[:, 2] - o[2]))
        s.m.add('black', *A, ang=50); C, D = split(*B, -back(B[0])); s.m.add('black', *C, ang=50); s.m.add('paint', *D, ang=60)
        e = trimesh.creation.icosphere(2); s.m.add('mirror', e.vertices * [.002, b * .74, w * .82] + [o[0] + .047, y + .003, o[2]] + np.stack([.12 * w * .82 * e.vertices[:, 2], 0 * e.vertices[:, 0], 0 * e.vertices[:, 0]], 1), e.faces, ang=80)
        s.m.tube('black', [p + [0, 0, -.02], p + [.0, .012, .04], [o[0] + .01, y - .035, z + .09]], [.032, .024, .03], 12)


KEEP = dict(paint=.036, glass=.04, black=.03, lens=.025, redlens=.025, well=.05, plastic=.03, clad=.03)


def _rbox(m, mat, o, d, r, rot=0, **k):
    q = np.array(d) / 2; r = min(r, q.min() * .95); f = lambda X, Y, Z: np.sqrt(np.maximum(np.abs(X) - q[0] + r, 0) ** 2 + np.maximum(np.abs(Y) - q[1] + r, 0) ** 2 + np.maximum(np.abs(Z) - q[2] + r, 0) ** 2) + np.minimum(np.maximum(np.maximum(np.abs(X) - q[0] + r, np.abs(Y) - q[1] + r), np.abs(Z) - q[2] + r), 0) - r
    h = min(.022, q.min() / 1.6); V, F = iso(f, -q - h, q + h, h, 500); c, s = np.cos(rot), np.sin(rot); V = V @ np.array([[c, s, 0], [-s, c, 0], [0, 0, 1]]); m.add(mat, V + np.array(o), F, ang=70, **k)


def stroke(p, w): return LineString(p).buffer(w / 2, cap_style=2, join_style=2)
def VW(r):
    w = r * .17; v = stroke([(-.40 * r, .98 * r), (0, .10 * r), (.40 * r, .98 * r)], w); W = stroke([(-.86 * r, .52 * r), (-.40 * r, -.86 * r), (0, .0 * r), (.40 * r, -.86 * r), (.86 * r, .52 * r)], w)
    cut = Polygon([(-r, .02 * r), (r, .02 * r), (r, .10 * r), (-r, .10 * r)]); return shapely.unary_union([v, W]).difference(cut).intersection(shapely.Point(0, 0).buffer(r, 40))
def ARROW(r):
    wing = Polygon([(-.55, -.05), (-.2, .62), (.42, .78), (.62, .55), (.2, .42), (.62, .32), (.55, .12), (.12, .12), (.5, -.08), (.38, -.25), (-.02, -.18), (-.02, -.62), (.16, -.62), (-.16, -.95), (-.48, -.62), (-.28, -.62), (-.28, -.1)]); return shapely.affinity.scale(wing, r, r, origin=(0, 0))


def half(pts): return [(-.2, pts[0][1])] + pts + [(-.2, pts[-1][1])]


def golf5():
    c = dict(L=4.204, W=.8795, H=1.485, R=.316, Ra=.352, wx=(.880, 3.458), rim=.212, tyre=.205, well=.60, flare=.010, kf=.10, kr=.10, kh=.085, kp=.055, krg=.06, ybelt=.955, lean=.475, camp=.006,
        plan=[(0, .955), (.45, .985), (.9, .995), (1.6, 1), (2.6, 1), (3.3, .998), (3.8, .975), (4.2, .93)],
        sec=[(.15, .90), (.22, .935), (.30, .972), (.42, .992), (.56, 1), (.70, .997), (.82, .98), (.90, .955), (.96, .92), (1.03, .85)], crease=[(0, .84), (1.2, .875), (2.5, .895), (3.8, .92), (4.2, .92)],
        nose=[(.15, .10), (.22, .05), (.32, .012), (.45, 0), (.53, .001), (.58, .010), (.63, .027), (.70, .05), (.78, .10), (.84, .17), (.95, .40)], nplan=[(0, 0), (.2, .008), (.4, .035), (.55, .078), (.68, .15), (.78, .25), (.86, .42), (.9, .55)],
        tail=[(.15, 4.05), (.24, 4.14), (.36, 4.19), (.50, 4.204), (.57, 4.202), (.62, 4.184), (.67, 4.158), (.75, 4.15), (.88, 4.135), (1.0, 4.09), (1.1, 4.05)], tplan=[(0, 0), (.3, .012), (.5, .04), (.65, .09), (.76, .17), (.84, .28), (.9, .42)],
        bot=[(0, .20), (.5, .17), (1.3, .165), (3.0, .165), (3.8, .20), (4.2, .26)], hood=[(0, .70), (.12, .765), (.3, .835), (.6, .90), (.9, .945), (1.15, .975), (1.5, .985), (3.0, 1.0), (3.6, 1.025), (4.0, 1.03), (4.2, 1.0)],
        hcrown=[(0, 0), (.3, .006), (.5, .02), (.65, .045), (.78, .09), (.9, .16)], hline=[(0, .30), (.15, .40), (.5, .56), (1.1, .69), (1.3, .72), (1.45, 1.2), (4.2, 1.2)], hstep=.009,
        ws=((1.10, .965), (1.965, 1.415)), wplan=[(0, 0), (.3, .03), (.5, .095), (.65, .19), (.75, .29), (.9, .45)], gw=[(1.0, .785), (1.5, .807), (2.4, .812), (3.2, .803), (3.8, .765), (4.2, .725)],
        roof=[(1.7, 1.36), (1.95, 1.427), (2.25, 1.470), (2.65, 1.485), (3.1, 1.474), (3.5, 1.448), (3.9, 1.408), (4.1, 1.38)], rcrown=[(0, 0), (.3, .008), (.45, .022), (.6, .05), (.8, .12)],
        rglass=[(.8, 4.02), (.95, 4.085), (1.1, 4.035), (1.25, 3.965), (1.36, 3.91), (1.45, 3.87)], rplan=[(0, 0), (.3, .02), (.5, .062), (.65, .13), (.75, .21), (.9, .36)])
    s = Car(c); m = s.m; mx = np.maximum
    # vjetrobran i zadnje staklo
    s.region('plastic', view(poly(half([(0, .90), (.70, .90), (.735, .985), (.70, 1.0), (.60, .985), (0, .975)]), .01), 'f', 1.03, 1.6))
    s.region('black', view(poly(half([(.0, .955), (.60, .955), (.735, .985), (.715, 1.045), (.575, 1.37), (.45, 1.41), (0, 1.428)]), .03), 'f', .9, 2.15)); V = m.parts.pop(); s.b_v = V
    ws = lambda g: view(g, 'f', .9, 2.15)
    def pane(vf, d, mat='glass', rest='black'): A, B = split(vf[0], vf[1], d(*vf[0].T)); s.put(mat, A); s.put(rest, B)
    pane((V[1], V[3]), ws(poly(half([(0, 1.005), (.62, 1.03), (.665, 1.045), (.545, 1.345), (.42, 1.385), (0, 1.398)]), .03)))
    d = view(poly(half([(0, 1.02), (.60, 1.02), (.655, 1.045), (.60, 1.27), (.555, 1.36), (.45, 1.378), (0, 1.385)]), .03), 'r', 3.6); s.b.refine(d, .02, 1); vf = s.b.take(d); pane(vf, view(poly(half([(0, 1.045), (.575, 1.045), (.62, 1.065), (.57, 1.26), (.525, 1.335), (.43, 1.35), (0, 1.357)]), .03), 'r', 3.6))
    # bočna stakla
    side = view(poly([(1.36, .975), (1.44, 1.045), (1.70, 1.21), (1.93, 1.325), (2.2, 1.385), (2.6, 1.402), (3.0, 1.385), (3.20, 1.345), (3.27, 1.27), (3.335, 1.08), (3.33, 1.005), (2.4, .975)], .025), 's'); s.b.refine(side, .02, 1); vf = s.b.take(side)
    panes = shapely.unary_union([poly([(1.575, .998), (1.60, 1.12), (1.76, 1.225), (1.96, 1.318), (2.17, 1.364), (2.235, 1.37), (2.255, .999)], .014), poly([(2.375, 1.002), (2.36, 1.38), (2.62, 1.386), (2.90, 1.375), (2.955, 1.018)], .014), poly([(2.985, 1.02), (2.93, 1.372), (3.0, 1.366), (3.17, 1.33), (3.235, 1.26), (3.30, 1.08), (3.295, 1.03)], .014)]); pane(vf, view(panes, 's'))
    # farovi
    lampF = poly([(.405, .640), (.435, .795), (.56, .83), (.72, .855), (1.0, .885), (1.0, .60), (.60, .615)], .035); lampS = poly([(-.2, .55), (.24, .605), (.36, .650), (.455, .745), (.47, .815), (.42, .845), (.25, .85), (-.2, .95)], .035); lf, ls = view(lampF, 'f', hi=.7), view(lampS, 's')
    s.recess('bowl', lambda x, y, z: mx(lf(x, y, z), ls(x, y, z)), .05, 1.6, keep='lens')
    s.reflector(.535, .728, .062, back=.028); s.reflector(.685, .735, .074, back=.036)
    p, _ = s.b.hit('f', .80, .72); m.ell('orange', p + [.05, .03, -.02], (.018, .02, .018), 2)
    # maska: crna udubljenja i letvice u boji auta s hromom
    gr = view(poly(half([(0, .632), (.35, .632), (.415, .755), (.39, .778), (0, .778)]), .012), 'f', hi=.5); s.recess('plastic', gr, .035, 3)
    for y0, e in ((.670, .375), (.722, .40)):
        for mat, dy, r, out in (('paint', 0, .0125, .004), ('chrome', .0125, .003, .012)):
            pts = []
            for z in np.linspace(0, e, 14): p, n = s.b.hit('f', z, y0 + dy); pts.append(p + n * -.004 + np.array([-out + .004, 0, 0]))
            m.tube(mat, pts, r, 10)
    s.badge('f', 0, .708, .066)
    # branik: usis, maglenke
    low = view(poly(half([(0, .235), (.40, .245), (.455, .275), (.42, .395), (0, .395)]), .012), 'f', hi=.6); s.recess('plastic', low, .06, 2.5)
    for y0 in (.27, .30, .33, .36):
        pts = []
        for z in np.linspace(0, .425, 10): p, n = s.b.hit('f', z, y0); pts.append(p + [.022, 0, 0])
        m.tube('plastic', pts, .005, 6)
    fog = view(poly([(.50, .255), (.76, .29), (.795, .345), (.775, .385), (.50, .395), (.485, .33)], .022), 'f', hi=.7); s.recess('plastic', fog, .05, 2)
    for y0 in (.29, .322, .354): m.tube('plastic', [s.b.hit('f', z, y0)[0] + [.018, 0, 0] for z in np.linspace(.51, .64, 6)], .005, 6)
    p, n = s.b.hit('f', .715, .335); q = np.array([-1, 0, .25]); m.lathe('chrome', [(0, -.03), (.03, -.02), (.041, .002), (.045, .0), (.046, -.03)], p + [.022, 0, 0], q, 28); m.lathe('bulb', [(.036, .0), (.02, .006), (0, .008)], p + [.020, 0, 0], q, 24)
    s.plate('f', .505); s.gap(view(poly(half([(0, .575), (.55, .572), (.9, .565), (1.2, .565), (1.2, .1), (0, .1)])), 'f', hi=.53))
    s.gap(view(poly(half([(0, .612), (.41, .612), (1.2, .60), (1.2, .1), (0, .1)])), 'f', hi=.53))
    # zadnja svjetla
    rr = view(poly([(.445, .885), (.455, .80), (.50, .765), (.70, .757), (1.0, .765), (1.0, 1.02), (.80, 1.005), (.55, .975), (.475, .945)], .04), 'r', 3.5); rs = view(poly([(4.6, .74), (3.99, .765), (3.89, .80), (3.80, .985), (3.815, 1.005), (4.6, 1.05)], .02), 's')
    tl = lambda x, y, z: mx(rr(x, y, z), rs(x, y, z)); s.recess('red', tl, .045, 1.4, keep='redlens')
    for z, r in ((.555, .052), (.715, .062)):
        p, n = s.b.hit('r', z, .877); d = np.array([1, 0, .12 + .5 * (z > .6)]); m.lathe('redc', [(0, -.02), (r * .4, -.018), (r * .9, 0), (r, .004), (r * 1.08, -.02)], p - [.012, 0, 0], d, 32); m.lathe('bowl', [(0, .003), (r * .3, .002), (r * .42, -.01)], p - [.012, 0, 0], d, 24)
    # letvice na vratima, kvake
    for a, b in ((1.42, 2.28), (2.36, 3.03)): s.strip('paint', a, b, lambda x: .567 + (x - 1.4) * .006, .05, .013)
    s.handle(2.17, .845); s.handle(2.99, .858)
    # spojevi
    hood = poly([(-.3, -.5), (-.3, .43), (.12, .425), (.30, .56), (.55, .635), (1.0, .715), (1.25, .742), (1.33, .73), (1.33, -.5)], .03)
    s.gap(lambda x, y, z: mx(sd(hood, x, np.abs(z)), .80 - y - 1e3 * (x > .5) * 0))
    s.gap(view(poly([(1.355, 1.02), (1.33, .85), (1.325, .40), (1.36, .265), (2.32, .265), (2.318, 1.2), (1.6, 1.3)], .05), 's')); s.gap(view(poly([(2.318, 1.2), (2.32, .265), (2.86, .265), (2.93, .36), (3.02, .56), (3.18, .74), (3.33, .86), (3.37, 1.01), (3.36, 1.2)], .05), 's'))
    s.gap(view(poly(half([(0, .655), (.52, .655), (.60, .69), (.625, .76), (.632, .99), (.68, 1.07), (.64, 1.30), (.56, 1.45), (0, 1.45)]), .02), 'r', 3.86)); s.gap(view(poly([(4.6, .1), (3.80, .1), (3.80, .628), (4.6, .628)]), 's', z0=-1)); s.gap(view(poly([(4.6, .1), (3.80, .1), (3.80, .47), (4.6, .47)]), 's', z0=-1), .0016)
    s.gap(view(poly([(3.48, .83), (3.64, .83), (3.64, .98), (3.48, .98)], .045), 's'), .0016)
    s.gap(view(poly([(1.95, .50), (3.885, .50), (3.885, 1.0), (1.95, 1.0)]), 't', 1.98) if False else (lambda x, y, z: mx(np.abs(np.abs(z) - .535) - .001, 1.40 - y)), .002)
    # spojler, treće svjetlo, antena, brisači
    sp = lambda x, y, z: smax(smax(np.abs(y - (1.392 - (x - 3.9) * .16 - .10 * np.abs(z) ** 2)) - .02, np.abs(z) - .565, .02), smax(x - (3.985 - .18 * np.abs(z) ** 2.2), 3.70 - x, .01), .02)
    V, F = iso(sp, (3.66, 1.28, -.01), (4.05, 1.46, .60), .0075, 2400); V, F = split(V, F, -V[:, 2] + 1e-5)[0]; g = grad(sp, V); m.add('paint', V, F, g / np.linalg.norm(g, axis=1, keepdims=True))
    _rbox(m, 'red', (3.978, 1.379, 0), (.02, .018, .30), .006, mirror=False)
    for a, b in (((1.16, -.02), (1.42, .53)), ((1.20, -.60), (1.36, -.06))):
        pts = [s.b.hit('t', a[0] + (b[0] - a[0]) * t, a[1] + (b[1] - a[1]) * t)[0] + [0, .014, 0] for t in np.linspace(0, 1, 8)]; m.tube('plastic', pts, .007, 6, mirror=False)
    pts = [s.b.hit('r', z, 1.07 + .012 * (z + .03))[0] + [.016, 0, 0] for z in np.linspace(-.02, -.36, 6)]; m.tube('plastic', pts, .009, 6, mirror=False); m.lathe('plastic', [(.026, -.02), (.026, .02), (.015, .028), (0, .03)], s.b.hit('r', 0, 1.055)[0], (1, 0, 0), 18, mirror=False)
    m.tube('plastic', [(3.78, 1.41, 0), (3.80, 1.44, 0), (3.93, 1.50, 0)], [.022, .012, .004], 8, mirror=False)
    s.badge('r', 0, .90, .064); s.word('GOLF', 'r', .49, .735, .032); s.word('TDI', 'r', -.50, .735, .032); s.plate('r', .535)
    s.mirror(1.545, 1.035); s.cabin(.95, (2.12, 2.95), 1.45)
    s.put('paint', (s.b.V, s.b.F))
    def spokes(r):
        out = [shapely.Point(0, 0).buffer(r * .34, 32)]
        for i in range(9): g = Polygon([(-.0145, 0), (.0145, 0), (.0135, r * .55), (.021, r * .95), (-.021, r * .95), (-.0135, r * .55)]); out.append(shapely.affinity.rotate(g, i * 40, origin=(0, 0)))
        return out
    hub = s.wheel(spokes); m.extrude('chrome', VW(.0215), (0, 0, hub - .001), (1, 0, 0), (0, 1, 0), .0015, group='wheel', mirror=False)
    m.save(OUT + '/mesh-golf5.js', 'golf5'); return s


def karoq():
    c = dict(L=4.382, W=.9205, H=1.60, R=.345, Ra=.388, wx=(.872, 3.510), rim=.236, tyre=.215, well=.62, flare=.006, kf=.09, kr=.09, kh=.06, kp=.06, krg=.06, ybelt=1.085, lean=.42, camp=.007,
        plan=[(0, .965), (.45, .99), (.9, 1), (1.6, .995), (2.6, .995), (3.4, 1), (3.9, .985), (4.38, .945)],
        sec=[(.15, .91), (.24, .945), (.34, .975), (.46, .985), (.60, .98), (.75, .987), (.90, 1), (1.0, .985), (1.06, .955), (1.12, .90)], crease=[(0, .93), (1.2, .955), (2.5, .975), (3.8, 1.0), (4.38, 1.0)],
        nose=[(.15, .12), (.24, .055), (.34, .018), (.48, 0), (.60, .003), (.70, .018), (.80, .03), (.90, .055), (.96, .10), (1.02, .22), (1.1, .5)], nplan=[(0, 0), (.2, .006), (.4, .028), (.55, .064), (.70, .13), (.80, .22), (.88, .36), (.95, .52)],
        tail=[(.15, 4.20), (.24, 4.30), (.36, 4.365), (.50, 4.382), (.60, 4.378), (.68, 4.345), (.80, 4.335), (.95, 4.345), (1.05, 4.325), (1.15, 4.275), (1.25, 4.22)], tplan=[(0, 0), (.3, .012), (.5, .036), (.65, .075), (.78, .145), (.87, .25), (.95, .42)],
        bot=[(0, .25), (.5, .20), (1.3, .19), (3.0, .19), (3.8, .23), (4.38, .32)], hood=[(0, .90), (.12, .945), (.3, .985), (.6, 1.025), (.9, 1.055), (1.15, 1.08), (1.5, 1.095), (3.0, 1.115), (3.6, 1.15), (4.1, 1.16), (4.38, 1.12)],
        hcrown=[(0, 0), (.3, .004), (.5, .012), (.65, .028), (.78, .06), (.9, .12)], hline=[(0, .38), (.2, .46), (.6, .54), (1.1, .60), (1.35, .64), (1.5, 1.2), (4.38, 1.2)], hstep=.012,
        ws=((1.13, 1.07), (1.945, 1.53)), wplan=[(0, 0), (.3, .03), (.5, .09), (.65, .18), (.75, .27), (.9, .42)], gw=[(1.0, .805), (1.5, .83), (2.4, .838), (3.2, .835), (3.9, .80), (4.38, .76)],
        roof=[(1.7, 1.48), (1.95, 1.542), (2.25, 1.578), (2.65, 1.590), (3.1, 1.585), (3.6, 1.562), (4.0, 1.530), (4.3, 1.50)], rcrown=[(0, 0), (.3, .006), (.45, .018), (.6, .045), (.8, .12)],
        rglass=[(.9, 4.18), (1.05, 4.295), (1.2, 4.255), (1.35, 4.165), (1.48, 4.085), (1.6, 4.0)], rplan=[(0, 0), (.3, .02), (.5, .058), (.65, .115), (.75, .19), (.9, .34)])
    s = Car(c); m = s.m; mx = np.maximum; inv = lambda d: (lambda *q: -d(*q))
    s.region('plastic', view(poly(half([(0, 1.0), (.72, 1.0), (.765, 1.10), (.72, 1.118), (.60, 1.095), (0, 1.082)]), .01), 'f', 1.05, 1.65))
    ws = lambda g: view(g, 'f', .95, 2.15); d = ws(poly(half([(0, 1.06), (.60, 1.06), (.765, 1.10), (.745, 1.16), (.61, 1.48), (.48, 1.522), (0, 1.542)]), .03)); s.b.refine(d, .02, 1); vf = s.b.take(d)
    def pane(vf, d): A, B = split(vf[0], vf[1], d(*vf[0].T)); s.put('glass', A); s.put('black', B)
    pane(vf, ws(poly(half([(0, 1.11), (.64, 1.135), (.695, 1.155), (.58, 1.455), (.45, 1.495), (0, 1.51)]), .03)))
    d = view(poly(half([(0, 1.145), (.60, 1.145), (.69, 1.175), (.625, 1.42), (.58, 1.47), (.45, 1.485), (0, 1.49)]), .03), 'r', 3.8); s.b.refine(d, .02, 1); pane(s.b.take(d), view(poly(half([(0, 1.175), (.585, 1.175), (.65, 1.20), (.59, 1.40), (.55, 1.44), (.43, 1.455), (0, 1.46)]), .03), 'r', 3.8))
    side = poly([(1.42, 1.085), (1.50, 1.155), (1.72, 1.315), (1.93, 1.425), (2.2, 1.487), (2.6, 1.508), (3.1, 1.50), (3.45, 1.475), (3.70, 1.435), (3.86, 1.30), (3.80, 1.215), (3.62, 1.165), (3.2, 1.125), (2.4, 1.10)], .022); d = view(side, 's'); s.b.refine(d, .02, 1); vf = s.b.take(d)
    panes = shapely.unary_union([poly([(1.60, 1.115), (1.63, 1.225), (1.79, 1.335), (1.97, 1.42), (2.19, 1.468), (2.29, 1.477), (2.31, 1.123)], .014), poly([(2.42, 1.126), (2.405, 1.487), (2.70, 1.49), (3.02, 1.484), (3.20, 1.472), (3.215, 1.15)], .014), poly([(3.30, 1.16), (3.285, 1.467), (3.45, 1.45), (3.67, 1.41), (3.81, 1.30), (3.77, 1.235), (3.60, 1.187)], .016)]); pane(vf, view(panes, 's'))
    # hrom ispod stakala
    s.strip('chrome', 1.47, 3.60, P([(1.4, 1.079), (2.4, 1.094), (3.2, 1.118), (3.62, 1.157)]), .014, .005, 40)
    # maska
    hexo = poly(half([(0, .672), (.31, .672), (.415, .80), (.405, .873), (.35, .893), (0, .905)]), .022); hexi = hexo.buffer(-.017); d = view(hexo, 'f', hi=.5); s.b.refine(d, .02, 1); vf = s.b.take(d); di = view(hexi, 'f', hi=.5); A, B = split(vf[0], vf[1], di(*vf[0].T)); s.put('chrome', B, dz=lambda V: np.full(len(V), -.006)); s.put('plastic', A, dz=lambda V: np.clip(-di(*V.T) * 4, 0, .035))
    for z in np.arange(.022, .40, .0365):
        ys = [y for y in np.linspace(.66, .92, 80) if sd(hexi, z, y) < -.004]
        if len(ys) < 3: continue
        pts = [s.b.hit('f', z, y)[0] + [.004, 0, 0] for y in np.linspace(ys[0], ys[-1], 7)]; m.tube('black', pts, .0095, 8); m.tube('chrome', [p + [-.009, 0, 0] for p in pts], .003, 6)
    s.badge('f', 0, .945, .036, False)
    # farovi: uski, zaoštreni ka maski
    lf = view(poly([(.432, .815), (.436, .888), (.60, .917), (.80, .945), (1.1, .965), (1.1, .775), (.78, .775), (.60, .79)], .012), 'f', hi=.75); lb = view(poly([(-.2, .70), (.22, .775), (.36, .80), (.50, .895), (.545, .945), (.50, .957), (-.2, .99)], .014), 's')
    s.recess('bowl', lambda *q: mx(lf(*q), lb(*q)), .045, 1.5, keep='lens')
    for z, y, r in ((.545, .853, .034), (.675, .862, .036)): p, _ = s.b.hit('f', z, y); q = np.array([-1, 0, .1]); m.lathe('black', [(r * 1.2, -.03), (r * 1.2, .004), (r, .006)], p + [.03, 0, 0], q, 28); m.lathe('bulb', [(r, .004), (r * .8, .016), (r * .45, .023), (0, .025)], p + [.03, 0, 0], q, 28)
    pts = [s.b.hit('f', z, y)[0] + [.014, 0, 0] for z, y in ((.46, .872), (.56, .894), (.66, .908), (.74, .918))]; m.tube('bulb', pts, .005, 8)
    # maglenke odmah ispod farova
    fd = view(poly([(.485, .655), (.495, .728), (.86, .748), (.86, .672), (.80, .655)], .012), 'f', hi=.7); s.recess('black', fd, .035, 2.2, keep='lens')
    p, _ = s.b.hit('f', .60, .692); m.lathe('chrome', [(0, -.02), (.02, -.014), (.029, .002), (.032, -.002), (.032, -.02)], p + [.022, 0, 0], (-1, 0, .1), 24); m.lathe('bulb', [(.026, -.002), (.015, .006), (0, .008)], p + [.022, 0, 0], (-1, 0, .1), 20); p, _ = s.b.hit('f', .71, .70); m.ell('orange', p + [.026, 0, 0], (.012, .018, .035), 2)
    # donji usis i zaštita
    low = view(poly(half([(0, .37), (.50, .375), (.60, .43), (.56, .515), (.46, .535), (0, .535)]), .014), 'f', hi=.6); s.recess('plastic', low, .055, 2.4)
    for y in (.41, .45, .49): m.tube('clad', [s.b.hit('f', z, y)[0] + [.02, 0, 0] for z in np.linspace(0, .54, 11)], .006, 6)
    s.region('silver', view(poly(half([(0, .255), (.40, .262), (.47, .315), (.43, .338), (0, .325)]), .01), 'f', hi=.6), refine=1); s.plate('f', .585)
    s.region('clad', view(poly(half([(0, .1), (1.2, .1), (1.2, .47), (.80, .47), (.68, .44), (.62, .355), (0, .345)]), .01), 'f', hi=.62), refine=1)
    # plastične obloge oko točkova i pragova
    def arch(x, y, z):
        q = np.full(np.broadcast(x, y, z).shape, 9.)
        for w in c['wx']: q = np.minimum(q, np.hypot(x - w, y - c['R']) - c['Ra'] - .052)
        return mx(np.minimum(q, sd(poly([(.62, .0), (.62, .37), (3.7, .37), (3.7, .0)]), x, y)), .30 - np.abs(z))
    s.region('clad', arch, refine=1); s.region('clad', view(poly([(3.6, .0), (3.86, .47), (3.95, .52), (4.6, .52), (4.6, .0)]), 's'), refine=1); s.region('clad', view(poly(half([(0, .1), (1.2, .1), (1.2, .52), (0, .52)])), 'r', 3.9), refine=1)
    # zadnja svjetla u obliku slova C
    rr = view(poly([(.445, .985), (.46, 1.075), (.56, 1.112), (.78, 1.125), (1.1, 1.13), (1.1, .905), (.74, .905), (.69, .955), (.50, .965)], .016), 'r', 3.7); rs = view(poly([(4.7, .88), (4.10, .915), (4.02, 1.02), (3.985, 1.10), (4.02, 1.125), (4.7, 1.14)], .014), 's')
    s.recess('red', lambda *q: mx(rr(*q), rs(*q)), .035, 1.4, keep='redlens')
    cc = [(.70, .938), (.80, .925), (.80, 1.085), (.62, 1.082), (.50, 1.052)]; pts = []
    for (a, b), (e, g) in zip(cc[:-1], cc[1:]):
        for t in np.linspace(0, 1, 7)[:-1]: p, n = s.b.hit('r', a + (e - a) * t, b + (g - b) * t); pts.append(p - n * .012)
    m.tube('redc', pts, .009, 8); p, _ = s.b.hit('r', .60, 1.018); m.ell('bowl', p - [.02, 0, 0], (.01, .018, .055), 2)
    s.region('red', view(poly([(.60, .565), (.60, .59), (.80, .60), (.80, .575)], .006), 'r', 4.0), refine=1)
    # kvake, spojevi
    s.handle(2.19, .985); s.handle(3.14, 1.005)
    hood = poly([(-.3, -.5), (-.3, .44), (.10, .44), (.25, .60), (.45, .70), (.9, .765), (1.25, .79), (1.36, .78), (1.36, -.5)], .03); s.gap(lambda x, y, z: mx(sd(hood, x, np.abs(z)), .915 - y))
    s.gap(view(poly([(1.42, 1.15), (1.40, .95), (1.385, .50), (1.42, .30), (2.375, .30), (2.375, 1.4), (1.7, 1.5)], .05), 's')); s.gap(view(poly([(2.375, 1.4), (2.375, .30), (2.93, .30), (2.99, .42), (3.10, .62), (3.26, .80), (3.38, .92), (3.41, 1.10), (3.39, 1.4)], .05), 's'))
    s.gap(view(poly(half([(0, .665), (.56, .668), (.655, .72), (.688, .90), (.70, 1.12), (.725, 1.20), (.69, 1.42), (.60, 1.60), (0, 1.60)]), .02), 'r', 4.02)); s.gap(view(poly([(4.7, .1), (3.99, .1), (3.96, .60), (4.06, .70), (4.7, .70)], .02), 's', z0=-1)); s.gap(view(poly([(-.3, .1), (.48, .1), (.50, .60), (.44, .768), (-.3, .768)], .02), 's', z0=-1))
    s.gap(view(poly([(3.62, .93), (3.79, .93), (3.79, 1.08), (3.62, 1.08)], .04), 's'), .0016); s.gap(lambda x, y, z: mx(np.abs(np.abs(z) - .565) - .001, 1.50 - y), .002)
    # reljef na boku i hauba
    # krovni nosači
    top = lambda x, z: s.b.hit('t', x, z)[0]; X = np.linspace(2.0, 3.86, 26); pts = [top(x, .60) + [0, .034 * min(1, 6 * (1 - abs(2 * i / 25 - 1))) ** .5 - .004, 0] for i, x in enumerate(X)]; m.tube('silver', pts, .0125, 10)
    sp = lambda x, y, z: smax(smax(np.abs(y - (1.508 - (x - 4.05) * .13 - .09 * np.abs(z) ** 2)) - .02, np.abs(z) - .60, .02), smax(x - (4.185 - .17 * np.abs(z) ** 2.2), 3.84 - x, .01), .02)
    V, F = iso(sp, (3.80, 1.38, -.01), (4.24, 1.58, .64), .0075, 2400); V, F = split(V, F, -V[:, 2] + 1e-5)[0]; g = grad(sp, V); m.add('paint', V, F, g / np.linalg.norm(g, axis=1, keepdims=True)); _rbox(m, 'red', (4.176, 1.492, 0), (.02, .018, .32), .006, mirror=False)
    for a, b in (((1.19, -.02), (1.45, .55)), ((1.23, -.62), (1.39, -.06))): m.tube('plastic', [top(a[0] + (b[0] - a[0]) * t, a[1] + (b[1] - a[1]) * t) + [0, .014, 0] for t in np.linspace(0, 1, 8)], .007, 6, mirror=False)
    m.tube('plastic', [s.b.hit('r', z, 1.20 + .012 * (z + .03))[0] + [.016, 0, 0] for z in np.linspace(-.02, -.36, 6)], .009, 6, mirror=False); m.lathe('plastic', [(.026, -.02), (.026, .02), (.015, .028), (0, .03)], s.b.hit('r', 0, 1.185)[0], (1, 0, 0), 18, mirror=False)
    m.tube('paint', [(3.80, 1.535, 0), (3.86, 1.568, 0), (3.95, 1.592, 0), (3.99, 1.575, 0)], [.028, .02, .010, .006], 10, mirror=False)
    s.badge('r', 0, 1.075, .043, False); s.word('ŠKODA', 'r', .33, .925, .030); s.word('KAROQ', 'r', -.33, .925, .030); s.plate('r', .80)
    s.mirror(1.60, 1.175, (.085, .085, .12)); s.cabin(1.07, (2.16, 3.02), 1.56); s.put('paint', (s.b.V, s.b.F))
    def spokes(r):
        out = [shapely.Point(0, 0).buffer(r * .33, 32)]
        for i in range(5):
            for q in (-1, 1): out.append(shapely.affinity.rotate(Polygon([(q * .012, r * .2), (q * .036, r * .2), (q * .062, r * .95), (q * .030, r * .95)]), i * 72, origin=(0, 0)))
        return out
    hub = s.wheel(spokes); m.extrude('chrome', ARROW(.018), (0, 0, hub - .001), (1, 0, 0), (0, 1, 0), .0015, group='wheel', mirror=False)
    m.save(OUT + '/mesh-karoq.js', 'karoq'); return s


def superb():
    """Superb iV Combi, izgled od 2019. (duži nos, uska svjetla, široka maska)."""
    c = dict(L=4.862, W=.932, H=1.475, R=.334, Ra=.366, wx=(.945, 3.781), rim=.2286, tyre=.235, well=.62, flare=.006, kf=.09, kr=.10, kh=.05, kp=.055, krg=.06, ybelt=.965, lean=.45, camp=.009, target=100000,
        plan=[(0, .955), (.45, .985), (.95, .998), (1.7, 1), (2.8, 1), (3.7, .998), (4.3, .975), (4.86, .925)],
        sec=[(.13, .90), (.20, .94), (.30, .975), (.42, .99), (.56, .987), (.70, .993), (.80, 1), (.88, .985), (.95, .945), (1.03, .87)], crease=[(0, .80), (1.2, .825), (2.8, .85), (4.3, .875), (4.86, .88)],
        nose=[(.13, .11), (.20, .055), (.30, .018), (.42, 0), (.55, .002), (.65, .012), (.73, .024), (.80, .05), (.86, .11), (.92, .24), (1.0, .5)], nplan=[(0, 0), (.2, .008), (.4, .036), (.55, .078), (.70, .15), (.80, .24), (.88, .38), (.95, .55)],
        tail=[(.13, 4.68), (.22, 4.78), (.34, 4.845), (.46, 4.862), (.56, 4.858), (.63, 4.825), (.75, 4.815), (.88, 4.822), (.96, 4.80), (1.05, 4.75), (1.15, 4.69)], tplan=[(0, 0), (.3, .012), (.5, .038), (.65, .08), (.78, .155), (.87, .26), (.95, .44)],
        bot=[(0, .19), (.5, .155), (1.3, .145), (3.4, .145), (4.2, .18), (4.86, .27)], hood=[(0, .775), (.12, .82), (.3, .862), (.6, .908), (.95, .945), (1.3, .978), (1.6, .992), (3.2, 1.0), (4.0, 1.025), (4.5, 1.03), (4.86, 1.0)],
        hcrown=[(0, 0), (.3, .004), (.5, .013), (.65, .030), (.78, .065), (.9, .13)], hline=[(0, .36), (.2, .44), (.6, .54), (1.1, .62), (1.4, .66), (1.55, 1.2), (4.86, 1.2)], hstep=.007,
        ws=((1.30, .970), (2.165, 1.402)), wplan=[(0, 0), (.3, .032), (.5, .095), (.65, .185), (.75, .28), (.9, .43)], gw=[(1.2, .805), (1.7, .828), (2.7, .835), (3.7, .825), (4.3, .785), (4.86, .73)],
        roof=[(1.9, 1.345), (2.15, 1.409), (2.45, 1.443), (2.9, 1.455), (3.4, 1.449), (3.9, 1.424), (4.3, 1.392), (4.7, 1.35)], rcrown=[(0, 0), (.3, .007), (.45, .02), (.6, .047), (.8, .12)],
        rglass=[(.8, 4.70), (.95, 4.775), (1.05, 4.735), (1.18, 4.63), (1.30, 4.525), (1.42, 4.42)], rplan=[(0, 0), (.3, .02), (.5, .06), (.65, .12), (.75, .195), (.9, .34)])
    s = Car(c); m = s.m; mx = np.maximum
    s.region('plastic', view(poly(half([(0, .90), (.72, .90), (.77, .985), (.72, 1.003), (.60, .985), (0, .975)]), .01), 'f', 1.22, 1.8))
    ws = lambda g: view(g, 'f', 1.1, 2.4)
    def pane(vf, d): A, B = split(vf[0], vf[1], d(*vf[0].T)); s.put('glass', A); s.put('black', B)
    d = ws(poly(half([(0, .955), (.60, .955), (.765, .985), (.745, 1.04), (.60, 1.35), (.47, 1.387), (0, 1.408)]), .03)); s.b.refine(d, .02, 1); pane(s.b.take(d), ws(poly(half([(0, 1.0), (.64, 1.02), (.69, 1.04), (.57, 1.325), (.44, 1.362), (0, 1.378)]), .03)))
    d = view(poly(half([(0, 1.015), (.60, 1.015), (.675, 1.04), (.60, 1.265), (.55, 1.31), (.44, 1.327), (0, 1.333)]), .03), 'r', 4.2); s.b.refine(d, .02, 1); pane(s.b.take(d), view(poly(half([(0, 1.042), (.585, 1.042), (.635, 1.062), (.57, 1.245), (.52, 1.282), (.42, 1.296), (0, 1.302)]), .03), 'r', 4.2))
    side = poly([(1.60, .972), (1.70, 1.045), (1.95, 1.195), (2.16, 1.295), (2.42, 1.352), (2.85, 1.374), (3.4, 1.367), (3.85, 1.338), (4.20, 1.295), (4.42, 1.235), (4.36, 1.13), (4.22, 1.06), (3.9, 1.02), (3.2, .992), (2.4, .978)], .022); d = view(side, 's'); s.b.refine(d, .02, 1); vf = s.b.take(d)
    panes = shapely.unary_union([poly([(1.82, 1.0), (1.86, 1.105), (2.03, 1.21), (2.20, 1.29), (2.43, 1.336), (2.545, 1.344), (2.565, 1.005)], .014), poly([(2.675, 1.008), (2.66, 1.351), (2.95, 1.355), (3.30, 1.352), (3.50, 1.343), (3.53, 1.03)], .014), poly([(3.62, 1.036), (3.595, 1.336), (3.85, 1.315), (4.18, 1.273), (4.355, 1.222), (4.31, 1.145), (4.19, 1.082), (3.9, 1.045)], .016)]); pane(vf, view(panes, 's'))
    s.strip('chrome', 1.66, 4.17, P([(1.6, .967), (2.4, .973), (3.2, .987), (3.9, 1.014), (4.2, 1.045)]), .013, .005, 46)
    # maska: široka, s duplim uspravnim letvicama
    hexo = poly(half([(0, .535), (.33, .535), (.455, .655), (.45, .722), (.40, .752), (0, .765)]), .022); hexi = hexo.buffer(-.016); d = view(hexo, 'f', hi=.5); s.b.refine(d, .02, 1); vf = s.b.take(d); di = view(hexi, 'f', hi=.5); A, B = split(vf[0], vf[1], di(*vf[0].T)); s.put('chrome', B, dz=lambda V: np.full(len(V), -.007)); s.put('plastic', A, dz=lambda V: np.clip(-di(*V.T) * 4, 0, .035))
    for i, z in enumerate(np.arange(.012, .44, .0235)):
        ys = [y for y in np.linspace(.53, .77, 80) if sd(hexi, z, y) < -.004]
        if len(ys) < 3: continue
        pts = [s.b.hit('f', z, y)[0] + [.004, 0, 0] for y in np.linspace(ys[0], ys[-1], 7)]; m.tube('black', pts, .0065, 8); m.tube('chrome', [p + [-.0065, 0, 0] for p in pts], .0022, 6)
    s.badge('f', 0, .805, .036, False)
    # farovi: niski, dodiruju masku i idu daleko u blatobran
    lf = view(poly([(.462, .655), (.468, .738), (.62, .772), (.80, .800), (1.1, .825), (1.1, .665), (.82, .642), (.62, .635)], .012), 'f', hi=.85); lb = view(poly([(-.2, .55), (.22, .635), (.38, .665), (.52, .748), (.585, .806), (.54, .818), (-.2, .86)], .014), 's')
    s.recess('bowl', lambda *q: mx(lf(*q), lb(*q)), .045, 1.5, keep='lens')
    for z, y, r in ((.565, .698, .031), (.695, .708, .033)): p, _ = s.b.hit('f', z, y); q = np.array([-1, 0, .1]); m.lathe('black', [(r * 1.2, -.03), (r * 1.2, .004), (r, .006)], p + [.03, 0, 0], q, 28); m.lathe('bulb', [(r, .004), (r * .8, .016), (r * .45, .023), (0, .025)], p + [.03, 0, 0], q, 28)
    for g in (((.485, .667), (.56, .652), (.66, .652), (.75, .660)), ((.50, .730), (.60, .752), (.70, .768), (.77, .778))): m.tube('bulb', [s.b.hit('f', z, y)[0] + [.013, 0, 0] for z, y in g], .0045, 8)
    # donji dio branika: usis cijelom širinom, hromirana letvica, uske LED maglenke
    low = view(poly(half([(0, .235), (.60, .245), (.74, .30), (.70, .385), (.50, .40), (0, .40)]), .014), 'f', hi=.6); s.recess('plastic', low, .055, 2.4)
    for y in (.275, .31, .345): m.tube('plastic', [s.b.hit('f', z, y)[0] + [.02, 0, 0] for z in np.linspace(0, .62, 12)], .006, 6)
    m.tube('chrome', [s.b.hit('f', z, .252 + .05 * max(0, z - .5) / .2)[0] + [-.002, 0, 0] for z in np.linspace(0, .70, 16)], .006, 8)
    m.tube('bulb', [s.b.hit('f', z, .355)[0] + [.012, 0, 0] for z in np.linspace(.57, .675, 5)], .009, 8); s.plate('f', .455)
    s.gap(view(poly([(-.3, .1), (.50, .1), (.52, .50), (.46, .633), (-.3, .633)], .02), 's', z0=-1))
    # zadnja svjetla u obliku slova C, hrom između njih
    rr = view(poly([(.40, .845), (.42, .925), (.55, .952), (.78, .965), (1.1, .972), (1.1, .770), (.73, .775), (.66, .822), (.46, .830)], .016), 'r', 4.2); rs = view(poly([(5.2, .74), (4.58, .775), (4.47, .885), (4.42, .955), (4.47, .975), (5.2, .985)], .014), 's')
    s.recess('red', lambda *q: mx(rr(*q), rs(*q)), .035, 1.4, keep='redlens')
    cc = [(.68, .802), (.80, .790), (.80, .935), (.62, .930), (.46, .902)]; pts = []
    for (a, b), (e, g) in zip(cc[:-1], cc[1:]):
        for t in np.linspace(0, 1, 7)[:-1]: p, n = s.b.hit('r', a + (e - a) * t, b + (g - b) * t); pts.append(p - n * .012)
    m.tube('redc', pts, .009, 8); p, _ = s.b.hit('r', .58, .868); m.ell('bowl', p - [.02, 0, 0], (.01, .014, .06), 2)
    m.tube('chrome', [s.b.hit('r', z, .838)[0] + [.001, 0, 0] for z in np.linspace(0, .405, 12)], .006, 8)
    s.region('plastic', view(poly(half([(0, .1), (.72, .1), (.70, .335), (0, .335)]), .02), 'r', 4.4), refine=1); m.tube('chrome', [s.b.hit('r', z, .335)[0] + [.002, 0, 0] for z in np.linspace(0, .70, 16)], .006, 8)
    s.region('red', view(poly([(.52, .455), (.52, .478), (.78, .488), (.78, .465)], .006), 'r', 4.5), refine=1)
    s.region('plastic', view(poly([(1.28, .0), (1.28, .205), (3.45, .205), (3.45, .0)]), 's'), refine=1)
    # kvake, spojevi, brazda na boku
    s.handle(2.44, .872); s.handle(3.46, .892)
    hood = poly([(-.3, -.5), (-.3, .43), (.10, .43), (.28, .58), (.50, .69), (.95, .765), (1.38, .79), (1.52, .78), (1.52, -.5)], .03); s.gap(lambda x, y, z: mx(sd(hood, x, np.abs(z)), .775 - y))
    s.gap(view(poly([(1.60, 1.04), (1.565, .85), (1.55, .40), (1.59, .235), (2.635, .235), (2.635, 1.3), (1.9, 1.35)], .05), 's')); s.gap(view(poly([(2.635, 1.3), (2.635, .235), (3.24, .235), (3.30, .36), (3.40, .55), (3.55, .72), (3.66, .83), (3.70, .98), (3.68, 1.3)], .05), 's'))
    s.gap(view(poly(half([(0, .605), (.56, .608), (.655, .66), (.690, .78), (.705, .97), (.72, 1.05), (.675, 1.27), (.58, 1.46), (0, 1.46)]), .02), 'r', 4.36)); s.gap(view(poly([(5.2, .1), (4.33, .1), (4.27, .56), (4.42, .645), (5.2, .645)], .02), 's', z0=-1))
    s.gap(view(poly([(4.02, .80), (4.19, .80), (4.19, .94), (4.02, .94)], .04), 's'), .0016); s.gap(lambda x, y, z: mx(np.abs(np.abs(z) - .56) - .001, 1.37 - y), .002)
    # krovni nosači, spojler, antena, brisači
    top = lambda x, z: s.b.hit('t', x, z)[0]; X = np.linspace(2.22, 4.28, 28); pts = [top(x, .585) + [0, .028 * min(1, 6 * (1 - abs(2 * i / 27 - 1))) ** .5 - .004, 0] for i, x in enumerate(X)]; m.tube('silver', pts, .0115, 10)
    sp = lambda x, y, z: smax(smax(np.abs(y - (1.345 - (x - 4.5) * .14 - .09 * np.abs(z) ** 2)) - .018, np.abs(z) - .575, .02), smax(x - (4.625 - .17 * np.abs(z) ** 2.2), 4.28 - x, .01), .02)
    V, F = iso(sp, (4.24, 1.22, -.01), (4.68, 1.42, .62), .0075, 2400); V, F = split(V, F, -V[:, 2] + 1e-5)[0]; g = grad(sp, V); m.add('paint', V, F, g / np.linalg.norm(g, axis=1, keepdims=True)); _rbox(m, 'red', (4.616, 1.329, 0), (.02, .016, .32), .006, mirror=False)
    for a, b in (((1.36, -.02), (1.62, .56)), ((1.40, -.63), (1.56, -.06))): m.tube('plastic', [top(a[0] + (b[0] - a[0]) * t, a[1] + (b[1] - a[1]) * t) + [0, .014, 0] for t in np.linspace(0, 1, 8)], .007, 6, mirror=False)
    m.tube('plastic', [s.b.hit('r', z, 1.062 + .012 * (z + .03))[0] + [.016, 0, 0] for z in np.linspace(-.02, -.36, 6)], .009, 6, mirror=False); m.lathe('plastic', [(.026, -.02), (.026, .02), (.015, .028), (0, .03)], s.b.hit('r', 0, 1.048)[0], (1, 0, 0), 18, mirror=False)
    m.tube('paint', [(4.02, 1.402, 0), (4.08, 1.436, 0), (4.17, 1.462, 0), (4.21, 1.445, 0)], [.028, .02, .010, .006], 10, mirror=False)
    s.word('ŠKODA', 'r', .17, .872, .046); s.word('SUPERB', 'r', .37, .748, .028); s.word('iV', 'r', -.42, .748, .030); s.plate('r', .535)
    s.mirror(1.80, 1.055, (.085, .075, .118)); s.cabin(.955, (2.40, 3.32), 1.43); s.put('paint', (s.b.V, s.b.F))
    def spokes(r):
        out = [shapely.Point(0, 0).buffer(r * .31, 32)]
        for i in range(5):
            for q in (-1, 1): out.append(shapely.affinity.rotate(Polygon([(q * .006, r * .2), (q * .030, r * .2), (q * .082, r * .95), (q * .052, r * .95)]), i * 72, origin=(0, 0)))
        return out
    hub = s.wheel(spokes); m.extrude('chrome', ARROW(.018), (0, 0, hub - .001), (1, 0, 0), (0, 1, 0), .0015, group='wheel', mirror=False)
    m.save(OUT + '/mesh-superb.js', 'superb'); return s


if __name__ == '__main__':
    for n in sys.argv[1:] or ['golf5', 'karoq', 'superb']: globals()[n]()

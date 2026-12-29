"""Alat za modele auta: karoserija kao polje udaljenosti, izrezana po konturama stakala, svjetala i spojeva.
Koordinate u metrima: x prema nazad, y gore, z bočno. Gradi se samo jedna strana, druga se zrcali u pregledniku."""
import numpy as np, json, base64
from scipy.interpolate import PchipInterpolator
from skimage.measure import marching_cubes
from shapely.geometry import Polygon, LineString
import shapely, trimesh, fast_simplification


def P(pts):
    a = np.array(pts, float); f = PchipInterpolator(a[:, 0], a[:, 1])
    return lambda x: f(np.clip(x, a[0, 0], a[-1, 0]))


def smax(a, b, k):
    h = np.maximum(k - np.abs(a - b), 0) / k
    return np.maximum(a, b) + h * h * k * .25


def smin(a, b, k): return -smax(-a, -b, k)
def step(a, b, x): t = np.clip((x - a) / (b - a), 0, 1); return t * t * (3 - 2 * t)


def poly(pts, r=0.0):
    g = Polygon(pts).buffer(0)
    return g.buffer(-r, 12).buffer(r, 12) if r else g


def sd(g, u, v):
    """Predznačena udaljenost do ruba 2D lika, unutra negativno."""
    u, v = np.broadcast_arrays(np.asarray(u, float), np.asarray(v, float)); sh = u.shape; p = np.stack([u.ravel(), v.ravel()], 1); best = np.full(len(p), 1e9)
    if g.geom_type == 'LineString': rings = [g.coords]
    else: rings = [q for a in (g.geoms if hasattr(g, 'geoms') else [g]) for q in [a.exterior.coords, *[i.coords for i in a.interiors]]]
    for ring in rings:
        c = np.array(ring)
        for a, b in zip(c[:-1], c[1:]):
            d = b - a; L = d @ d
            if L < 1e-14: continue
            t = np.clip(((p - a) @ d) / L, 0, 1); q = p - a - t[:, None] * d; best = np.minimum(best, (q * q).sum(1))
    best = np.sqrt(best)
    if g.geom_type != 'LineString': best = np.where(shapely.contains_xy(g, p[:, 0], p[:, 1]), -best, best)
    return best.reshape(sh)


def split(V, F, d):
    """Presijeci mrežu po d = 0. Vraća (unutra, vani)."""
    d = np.where(np.abs(d) < 1e-6, 1e-6, d); s = d < 0; V = list(map(tuple, V)); cache = {}
    def cut(a, b):
        k = (a, b) if a < b else (b, a)
        if k not in cache: t = d[a] / (d[a] - d[b]); cache[k] = len(V); V.append(tuple(np.array(V[a]) + t * (np.array(V[b]) - np.array(V[a]))))
        return cache[k]
    n = s[F].sum(1); I, O = [F[n == 3]], [F[n == 0]]; i2, o2 = [], []
    for f in F[(n == 1) | (n == 2)]:
        one = s[f].sum() == 1; k = int(np.argmax(s[f] == one)); a, b, c = f[k], f[(k + 1) % 3], f[(k + 2) % 3]; p, q = cut(a, b), cut(a, c)
        (i2 if one else o2).append((a, p, q)); (o2 if one else i2).extend([(p, b, c), (p, c, q)])
    V = np.array(V)
    return [clean(V, np.vstack(x + ([np.array(y)] if y else [])).astype(int)) for x, y in ((I, i2), (O, o2))]


def clean(V, F):
    if not len(F): return np.zeros((0, 3)), np.zeros((0, 3), int)
    u, i = np.unique(F, return_inverse=True); return V[u], i.reshape(-1, 3)


def vnorm(V, F):
    n = np.zeros_like(V); f = np.cross(V[F[:, 1]] - V[F[:, 0]], V[F[:, 2]] - V[F[:, 0]])
    for k in range(3): np.add.at(n, F[:, k], f)
    return n / np.maximum(np.linalg.norm(n, axis=1, keepdims=True), 1e-12)


def crease(V, F, ang=35):
    """Oštre ivice: posebne normale gdje se plohe lome."""
    f = np.cross(V[F[:, 1]] - V[F[:, 0]], V[F[:, 2]] - V[F[:, 0]]); fn = f / np.maximum(np.linalg.norm(f, axis=1, keepdims=True), 1e-12)
    _, w = np.unique(np.round(V, 5), axis=0, return_inverse=True); w = w.ravel(); by = {}
    for i, t in enumerate(F):
        for v in t: by.setdefault(w[v], []).append(i)
    c = np.cos(np.radians(ang)); nv, nn, nf, seen = [], [], [], {}
    for i, t in enumerate(F):
        r = []
        for v in t:
            g = by[w[v]]; n = sum(f[j] for j in g if fn[i] @ fn[j] > c); L = np.linalg.norm(n); n = n / L if L > 0 else fn[i]; k = (w[v], *np.round(n, 2))
            if k not in seen: seen[k] = len(nv); nv.append(V[v]); nn.append(n)
            r.append(seen[k])
        nf.append(r)
    return np.array(nv), np.array(nn), np.array(nf)


def iso(f, lo, hi, h, target=None):
    ax = [np.arange(a, b + h, h) for a, b in zip(lo, hi)]; X, Y, Z = np.meshgrid(*ax, indexing='ij', sparse=True)
    v, t, _, _ = marching_cubes(np.asarray(f(X, Y, Z), np.float32), 0, spacing=(h, h, h)); v = v + np.array(lo); t = t[:, ::-1]
    if target and len(t) > target: v, t = fast_simplification.simplify(v.astype(np.float32), t.astype(np.int32), target_count=target); v, t = v.astype(float), t.astype(int)
    v, t = clean(v, t); n = np.cross(v[t[:, 1]] - v[t[:, 0]], v[t[:, 2]] - v[t[:, 0]]).sum(0)
    vol = np.einsum('ij,ij->i', v[t[:, 0]], np.cross(v[t[:, 1]], v[t[:, 2]])).sum()
    return v, (t if vol > 0 else t[:, ::-1])


def simp(V, F, size=.03):
    """Pojednostavi površinu do prosječne ivice size, a rubove oblasti ostavi na mjestu."""
    import pymeshlab
    ms = pymeshlab.MeshSet(verbose=False); ms.add_mesh(pymeshlab.Mesh(V, F)); ms.meshing_merge_close_vertices(threshold=pymeshlab.PureValue(2e-5)); m = ms.current_mesh(); V, F = m.vertex_matrix(), m.face_matrix()
    e = np.sort(np.vstack([F[:, [0, 1]], F[:, [1, 2]], F[:, [2, 0]]]), axis=1); rim = (np.unique(e, axis=0, return_counts=True)[1] == 1).sum(); area = np.linalg.norm(np.cross(V[F[:, 1]] - V[F[:, 0]], V[F[:, 2]] - V[F[:, 0]]), axis=1).sum() / 2
    n = int(rim * 1.9 + area / (.43 * size * size))
    if len(F) > n: ms.meshing_decimation_quadric_edge_collapse(targetfacenum=n, qualitythr=.3, preserveboundary=True, boundaryweight=1000, preservenormal=True, optimalplacement=False, autoclean=True)
    m = ms.current_mesh(); return m.vertex_matrix().copy(), m.face_matrix().astype(int)


def text(t, h, bold=True):
    from matplotlib.textpath import TextPath
    from matplotlib.font_manager import FontProperties
    q = [Polygon(a) for a in TextPath((0, 0), t, size=h * 1.37, prop=FontProperties(family='DejaVu Sans', weight='bold' if bold else 'normal')).to_polygons() if len(a) > 3]; g = Polygon()
    for a in q: g = g.symmetric_difference(a.buffer(0))
    x0, _, x1, _ = g.bounds; return shapely.affinity.translate(g, -(x0 + x1) / 2, -h / 2)


def grad(f, V, e=.005):
    g = np.stack([f(*(V + e * np.eye(3)[k]).T) - f(*(V - e * np.eye(3)[k]).T) for k in range(3)], 1) / (2 * e)
    return g


class Model:
    def __init__(s): s.parts = []
    def add(s, mat, V, F, N=None, ang=35, group='car', mirror=True):
        if len(F) == 0: return
        if N is None: V, N, F = crease(np.asarray(V, float), np.asarray(F, int), ang)
        s.parts.append((mat, np.asarray(V, float), np.asarray(N, float), np.asarray(F, int), group, mirror))
    def tm(s, mat, m, **k): s.add(mat, m.vertices, m.faces, **k)
    # tijelo iz 2D lika u ravni (o + u*U + v*V), debljina t duž n
    def extrude(s, mat, g, o, U, Vv, t, **k):
        U, Vv = np.array(U, float), np.array(Vv, float); n = np.cross(U, Vv); n /= np.linalg.norm(n)
        for q in (g.geoms if hasattr(g, 'geoms') else [g]):
            m = trimesh.creation.extrude_polygon(q, t); v = np.array(m.vertices); s.add(mat, np.array(o) + v[:, :1] * U + v[:, 1:2] * Vv + v[:, 2:] * n, np.array(m.faces), **k)
    # rotaciono tijelo: profil (r, h), osa u pravcu d
    def lathe(s, mat, prof, o, d, n=28, **k):
        d = np.array(d, float); d /= np.linalg.norm(d); a = np.cross(d, [0, 1, 0] if abs(d[1]) < .9 else [1, 0, 0]); a /= np.linalg.norm(a); b = np.cross(d, a); V, F = [], []
        for r, h in prof:
            for i in range(n): w = 2 * np.pi * i / n; V.append(np.array(o) + d * h + r * (np.cos(w) * a + np.sin(w) * b))
        for j in range(len(prof) - 1):
            for i in range(n): p, q = j * n + i, j * n + (i + 1) % n; F += [(p, p + n, q), (q, p + n, q + n)]
        F = np.array(F)[:, ::-1]; s.add(mat, np.array(V), F, **k)
    def ell(s, mat, o, r, sub=3, **k): m = trimesh.creation.icosphere(sub); s.add(mat, m.vertices * np.array(r) + np.array(o), m.faces, ang=80, **k)
    def tube(s, mat, pts, r, n=10, **k):
        p = np.array(pts, float); t = np.gradient(p, axis=0); t /= np.linalg.norm(t, axis=1, keepdims=True); V, F = [], []; r = np.broadcast_to(r, len(p))
        for i in range(len(p)):
            a = np.cross(t[i], [0, 0, 1] if abs(t[i][2]) < .8 else [0, 1, 0]); a /= np.linalg.norm(a); b = np.cross(t[i], a)
            V += [p[i] + r[i] * (np.cos(2 * np.pi * j / n) * a + np.sin(2 * np.pi * j / n) * b) for j in range(n)]
        for i in range(len(p) - 1):
            for j in range(n): a, b = i * n + j, i * n + (j + 1) % n; F += [(a, b, a + n), (b, b + n, a + n)]
        for e, sgn in ((0, 1), (len(p) - 1, -1)): V.append(p[e]); c = len(V) - 1; F += [(c, e * n + (j + 1) % n, e * n + j)[::sgn] for j in range(n)]
        s.add(mat, np.array(V), np.array(F), ang=60, **k)

    def save(s, path, name):
        merged = {}
        for mat, V, N, F, g, mir in s.parts:
            e = merged.setdefault((mat, g, mir), [[], [], [], 0]); e[0].append(V); e[1].append(N); e[2].append(F + e[3]); e[3] += len(V)
        head, blob, tot = [], b'', 0
        for (mat, g, mir), (V, N, F, _) in merged.items():
            V, N, F = np.vstack(V), np.vstack(N), np.vstack(F); q = np.unique(np.hstack([np.round(V * 6500), np.round(N * 126)]), axis=0, return_inverse=True); a, i = q[0], q[1].ravel(); F = i[F]
            F = F[(F[:, 0] != F[:, 1]) & (F[:, 1] != F[:, 2]) & (F[:, 0] != F[:, 2])]
            # redoslijed po prvoj upotrebi: bolje se sažima
            o = np.full(len(a), -1); u, first = np.unique(F.ravel(), return_index=True); o[u[np.argsort(first)]] = np.arange(len(u)); inv = u[np.argsort(first)]; a, F = a[inv], o[F]
            wide = len(a) > 65535; head.append([mat, g, int(mir), len(a), len(F), int(wide)]); tot += len(F) * (2 if mir else 1)
            for b in (a[:, :3].astype('<i2').tobytes(), a[:, 3:].astype('i1').tobytes(), F.astype('<u4' if wide else '<u2').tobytes()): blob += b + b'\0' * (-len(b) % 4)
        open(path, 'w').write('(window.CarMesh=window.CarMesh||{}).%s={h:%s,b:"%s"};\n' % (name, json.dumps(head, separators=(',', ':')), base64.b64encode(blob).decode()))
        print(name, 'trouglova', tot, 'KB', len(blob) * 4 // 3 // 1024); return tot


class Body:
    """Ljuska auta s redoslijedom izrezivanja: svaka oblast uzima dio od ostatka."""
    def __init__(s, field, box, h, target): s.f = field; s.V, s.F = iso(field, *box, h, target); s.fix()
    def fix(s):
        for _ in range(4):
            g = grad(s.f, s.V); n = np.maximum((g * g).sum(1, keepdims=True), .2); st = s.f(*s.V.T)[:, None] * g / n; s.V = s.V - np.clip(st, -.006, .006)
        s.V[:, 2] = np.where(np.abs(s.V[:, 2]) < .004, 0, s.V[:, 2])
    def refine(s, d, w, times=1):
        """Usitni trouglove uz konturu da rub bude gladak."""
        for _ in range(times):
            v = d(*s.V.T); near = (np.abs(v[s.F]).min(1) < w) | ((v[s.F].min(1) < 0) & (v[s.F].max(1) > 0)); E = np.linalg.norm(s.V[s.F] - s.V[np.roll(s.F, -1, 1)], axis=2).max(1); f = near & (E > .021)
            if not f.any(): return
            s.V, s.F = trimesh.remesh.subdivide(s.V, s.F, face_index=np.where(f)[0]) if False else _sub(s.V, s.F, f)
    def take(s, d): a, b = split(s.V, s.F, d(*s.V.T)); s.V, s.F = b; return a
    def normals(s, V): g = grad(s.f, V); return g / np.maximum(np.linalg.norm(g, axis=1, keepdims=True), 1e-9)
    def hit(s, view, a, b, side=1):
        """Tačka na površini: 'f' sprijeda (z,y), 'r' straga (z,y), 's' sa strane (x,y), 't' odozgo (x,z)."""
        t = np.linspace(0, 1, 4000)
        if view == 'f': Q = np.stack([t * 2 - .1, t * 0 + b, t * 0 + a], 1)
        elif view == 'r': Q = np.stack([5.0 - t * 2.0, t * 0 + b, t * 0 + a], 1)
        elif view == 's': Q = np.stack([t * 0 + a, t * 0 + b, 1.1 - t], 1)
        else: Q = np.stack([t * 0 + a, 1.8 - t * 1.6, t * 0 + b], 1)
        i = np.argmax(s.f(*Q.T) < 0); return Q[i], s.normals(Q[i:i + 1])[0]


def _sub(V, F, mark):
    """Podjela s istim presjecima na zajedničkim ivicama (bez rupa)."""
    E = {}; V = list(V)
    for f in F[mark]:
        for a, b in ((0, 1), (1, 2), (2, 0)):
            k = tuple(sorted((f[a], f[b])))
            if k not in E: E[k] = len(V); V.append((V[k[0]] + V[k[1]]) / 2)
    out = []
    for f in F:
        m = [E.get(tuple(sorted((f[i], f[(i + 1) % 3])))) for i in range(3)]; c = sum(x is not None for x in m)
        if c == 0: out.append(tuple(f))
        elif c == 3: out += [(f[0], m[0], m[2]), (m[0], f[1], m[1]), (m[2], m[1], f[2]), tuple(m)]
        elif c == 1: i = next(i for i in range(3) if m[i] is not None); a, b, d = f[i], f[(i + 1) % 3], f[(i + 2) % 3]; out += [(a, m[i], d), (m[i], b, d)]
        else: i = next(i for i in range(3) if m[i] is None); a, b, d = f[i], f[(i + 1) % 3], f[(i + 2) % 3]; p, q = m[(i + 1) % 3], m[(i + 2) % 3]; out += [(a, b, p), (a, p, q), (q, p, d)]
    return np.array(V), np.array(out)

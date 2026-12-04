"""Gera o arquivo do bairro do Campo ACE a partir do croqui oficial (PDF vetorial) + ruas do OpenStreetMap.

Uso: python tools/croqui/croqui.py tools/croqui/rondonia.json
Dependências: tools/croqui/requirements.txt
"""
import math
import re

import numpy as np

ROTULO = re.compile(r"^(\d+(?:_\d+)?)/(\d+|\?)$")


def parse_rotulo(texto):
    m = ROTULO.match(texto.strip())
    if not m:
        return None
    return m.group(1), (None if m.group(2) == "?" else int(m.group(2)))


def ler_rotulos(pdf):
    import pymupdf
    pagina = pymupdf.open(pdf)[0]
    out = []
    for x0, y0, x1, y1, texto, *_ in pagina.get_text("words"):
        r = parse_rotulo(texto) or (re.fullmatch(r"\d+_\d+", texto.strip()) and (texto.strip(), None))  # "21_1" sem contagem
        if r:
            out.append({"num": r[0], "imoveis": r[1], "x": (x0 + x1) / 2, "y": (y0 + y1) / 2})
    return out


class Projecao:
    """Plano local em metros (equiretangular), suficiente para um bairro."""

    def __init__(self, lat0, lng0):
        self.lat0, self.lng0 = lat0, lng0
        self.kx = 111320 * math.cos(math.radians(lat0))
        self.ky = 110540

    def m(self, lat, lng):
        return (lng - self.lng0) * self.kx, (lat - self.lat0) * self.ky

    def ll(self, x, y):
        return self.lat0 + y / self.ky, self.lng0 + x / self.kx


def ajustar_afim(pares):
    """Mínimos quadrados: (x_pdf, y_pdf, 1) @ A.T -> (lat, lng). Retorna A (2x3) e o resíduo de cada par em metros."""
    X = np.array([[x, y, 1.0] for (x, y), _ in pares])
    Y = np.array([ll for _, ll in pares], dtype=float)
    sol, *_ = np.linalg.lstsq(X, Y, rcond=None)
    A = sol.T
    prev = X @ sol
    p = Projecao(*Y.mean(axis=0))
    res = [math.dist(p.m(*a), p.m(*b)) for a, b in zip(prev, Y)]
    return A, res


def aplicar_afim(A, x, y):
    lat, lng = A @ np.array([x, y, 1.0])
    return float(lat), float(lng)


# ---------- ruas do OSM, contornos e arquivo do bairro ----------

def baixar_ruas(bbox, cache):
    """Ruas com nome do OSM na caixa (s, w, n, e). Consulta o Overpass uma vez e guarda em `cache`."""
    import json, os, urllib.parse, urllib.request
    if not os.path.exists(cache):
        s, w, n, e = bbox
        q = f'[out:json][timeout:60];way["highway"]["name"]({s},{w},{n},{e});out geom;'
        for url in ("https://overpass-api.de/api/interpreter", "https://overpass.kumi.systems/api/interpreter"):
            req = urllib.request.Request(url, data=urllib.parse.urlencode({"data": q}).encode(),
                                         headers={"User-Agent": "campo-ace-croqui/1.0"})
            try:
                with urllib.request.urlopen(req, timeout=90) as r:
                    dados = json.load(r)
                break
            except Exception as erro:  # servidor público instável: tenta o espelho
                print("Overpass falhou em", url, erro)
        else:
            raise SystemExit("Overpass indisponível; tente mais tarde")
        os.makedirs(os.path.dirname(cache), exist_ok=True)
        with open(cache, "w", encoding="utf-8") as f:
            json.dump(dados, f, ensure_ascii=False)
    with open(cache, encoding="utf-8") as f:
        dados = json.load(f)
    return [{"nome": el["tags"]["name"], "coords": [(g["lat"], g["lon"]) for g in el["geometry"]]}
            for el in dados["elements"] if el.get("type") == "way" and "geometry" in el]


def _linha(rua, proj):
    from shapely.geometry import LineString
    return LineString([proj.m(lat, lng) for lat, lng in rua["coords"]])


def cruzamento(ruas, nome_a, nome_b, proj):
    from shapely.ops import unary_union
    a = unary_union([_linha(r, proj) for r in ruas if r["nome"] == nome_a])
    b = unary_union([_linha(r, proj) for r in ruas if r["nome"] == nome_b])
    pt = a.intersection(b)
    if pt.is_empty:
        raise ValueError(f"{nome_a} e {nome_b} não se cruzam")
    c = pt.centroid
    return proj.ll(c.x, c.y)


def faces(ruas, proj):
    from shapely.ops import polygonize, unary_union
    return list(polygonize(unary_union([_linha(r, proj) for r in ruas])))


def atribuir(faces_m, rotulos_m, dist_max=250):
    """Cada face vai para o rótulo mais próximo (0 se dentro), até dist_max metros; une as faces de cada rótulo.
    Face com 2+ rótulos dentro (rua sem nome no OSM) é dividida entre eles por Voronoi."""
    from shapely.geometry import MultiPoint, Point
    from shapely.ops import unary_union, voronoi_diagram
    grupos = {}
    pts = [(r["num"], Point(r["x"], r["y"])) for r in rotulos_m]
    for f in faces_m:
        dentro = [(n, p) for n, p in pts if f.contains(p)]
        if len(dentro) > 1:
            for cel in voronoi_diagram(MultiPoint([p for _, p in dentro]), envelope=f).geoms:
                n = next(n for n, p in dentro if cel.contains(p))
                grupos.setdefault(n, []).append(cel.intersection(f))
            continue
        num, d = min(((n, f.distance(p)) for n, p in pts), key=lambda t: t[1])
        if d <= dist_max:
            grupos.setdefault(num, []).append(f)
    return {n: unary_union(fs) for n, fs in grupos.items()}


def ruas_do_quarteirao(poligono, ruas, proj, tol=15, min_m=25):
    """Rua do quarteirão = acompanha a borda por min_m metros ou mais (rua de esquina só encosta na ponta).
    Mesma regra de ruasDoContorno() no app (registro.js)."""
    faixa = poligono.boundary.buffer(tol)
    comp = {}
    for r in ruas:
        comp[r["nome"]] = comp.get(r["nome"], 0) + _linha(r, proj).intersection(faixa).length
    return sorted(n for n, c in comp.items() if c >= min_m)


def alinhar(contornos, ruas, proj, d_viz=4, d_cruz=10, d_rua=6):
    """Alinha contornos desenhados à mão ao traçado das ruas: {num: [(lat, lng)...]} → mesmo formato.
    1) cantos de quarteirões vizinhos a menos de d_viz metros viram um ponto só (divisa igual);
    2) canto a até d_cruz m de um cruzamento vai para o cruzamento; senão, a até d_rua m de uma rua, vai para
       a linha do meio da rua; longe de tudo fica onde está; 3) lado entre dois cantos da mesma rua segue a curva dela."""
    import math
    from itertools import combinations
    from shapely.geometry import Point
    from shapely.ops import linemerge, substring, unary_union
    por_nome = {}
    for r in ruas:
        por_nome.setdefault(r["nome"], []).append(_linha(r, proj))
    def juntar(ls):
        u = unary_union(ls)
        return linemerge(u) if u.geom_type == "MultiLineString" else u
    linhas = {n: juntar(ls) for n, ls in por_nome.items()}
    cruz = []  # (ponto, {nomes})
    for a, b in combinations(linhas, 2):
        if linhas[a].distance(linhas[b]) > 0.01:
            continue
        g = linhas[a].intersection(linhas[b])
        for pt in getattr(g, "geoms", [g]):
            if pt.geom_type == "Point":
                cruz.append((pt, {a, b}))
    # 1) agrupa cantos próximos de quarteirões diferentes
    pts = [(k, i, proj.m(*v)) for k, vs in contornos.items() for i, v in enumerate(vs)]
    pai = list(range(len(pts)))
    def raiz(i):
        while pai[i] != i:
            pai[i] = pai[pai[i]]; i = pai[i]
        return i
    for i, j in combinations(range(len(pts)), 2):
        if pts[i][0] != pts[j][0] and math.dist(pts[i][2], pts[j][2]) < d_viz:
            pai[raiz(i)] = raiz(j)
    grupos = {}
    for i, (_, _, xy) in enumerate(pts):
        grupos.setdefault(raiz(i), []).append(xy)
    media = {g: (sum(x for x, _ in v) / len(v), sum(y for _, y in v) / len(v)) for g, v in grupos.items()}
    # 2) encaixa cada grupo no cruzamento ou na rua mais próxima
    encaixe = {}
    for g, (x, y) in media.items():
        p = Point(x, y)
        c = min(cruz, key=lambda t: t[0].distance(p), default=None)
        if c and c[0].distance(p) <= d_cruz:
            encaixe[g] = ((c[0].x, c[0].y), c[1])
            continue
        n = min(linhas, key=lambda n: linhas[n].distance(p))
        if linhas[n].distance(p) <= d_rua:
            q = linhas[n].interpolate(linhas[n].project(p)) if linhas[n].geom_type == "LineString" else                 min((l.interpolate(l.project(p)) for l in linhas[n].geoms), key=lambda q: q.distance(p))
            encaixe[g] = ((q.x, q.y), {n})
        else:
            encaixe[g] = ((x, y), set())
    # 3) monta os contornos; lado na mesma rua segue o traçado dela
    def trecho(nome, a, b):
        for parte in getattr(linhas[nome], "geoms", [linhas[nome]]):
            if parte.distance(Point(a)) < 0.5 and parte.distance(Point(b)) < 0.5:
                da, db = parte.project(Point(a)), parte.project(Point(b))
                seg = substring(parte, min(da, db), max(da, db))
                if seg.length <= 1.6 * math.dist(a, b) + 5:
                    meio = list(seg.coords)[1:-1]
                    return meio if da <= db else meio[::-1]
        return []
    saida, k0 = {}, 0
    for k, vs in contornos.items():
        cs = [encaixe[raiz(k0 + i)] for i in range(len(vs))]
        k0 += len(vs)
        out = []
        for i, (xy, nomes) in enumerate(cs):
            out.append(xy)
            prox_xy, prox_nomes = cs[(i + 1) % len(cs)]
            for nome in nomes & prox_nomes:
                out += trecho(nome, xy, prox_xy)
                break
        limpo = [p for i, p in enumerate(out) if math.dist(p, out[i - 1]) > 0.5] or out[:1]
        saida[k] = [proj.ll(x, y) for x, y in limpo]
    return saida


def encaixar(contornos, ruas, proj):
    """Troca cada contorno desenhado à mão pelas faces da malha de ruas que ele cobre ({num: [(lat, lng)...]} → mesmo formato).
    Face coberta por um só quarteirão (> 50%) vai inteira para ele; face dividida entre quarteirões é repartida pelos
    desenhos, e a sobra vai para o vizinho que mais encosta nela; face com área que não é quarteirão (praça, terreno)
    dá só a parte desenhada. Quarteirão sem face (borda do bairro) fica com alinhar() recortado pelos vizinhos."""
    from shapely.geometry import Polygon
    from shapely.ops import unary_union
    M = {k: Polygon([proj.m(*p) for p in v]).buffer(0) for k, v in contornos.items()}
    pedacos = {k: [] for k in M}
    for f in faces(ruas, proj):
        cob = {}
        for k, m in M.items():
            if f.intersects(m):
                a = f.intersection(m).area
                if a > 20 and (a / f.area > 0.15 or a / m.area > 0.1):
                    cob[k] = a / f.area
        if not cob:
            continue
        if len(cob) == 1 and next(iter(cob.values())) > 0.5:
            pedacos[next(iter(cob))].append(f)
            continue
        usado, parte = Polygon(), {}
        for k in sorted(cob, key=cob.get, reverse=True):
            parte[k] = f.intersection(M[k]).difference(usado)
            usado = usado.union(parte[k])
        if sum(cob.values()) >= 0.5:  # sobra entre os desenhos: cada parte cresce 2 m por vez até cobrir a face
            resto = f.difference(usado)
            for _ in range(60):
                if resto.area < 1:
                    break
                for k in parte:
                    g = parte[k].buffer(2).intersection(resto)
                    parte[k], resto = parte[k].union(g), resto.difference(g)
        for k, p in parte.items():
            pedacos[k].append(p)
    novos = {}
    for k, ps in pedacos.items():
        u = unary_union(ps).buffer(0.5).buffer(-0.5) if ps else None
        if u is None or u.is_empty or u.intersection(M[k]).area < 0.8 * M[k].area or u.area > 2.5 * M[k].area:
            continue
        novos[k] = max(getattr(u, "geoms", [u]), key=lambda g: g.area)  # partes soltas: fica a maior
    sem_face = {k: v for k, v in contornos.items() if k not in novos}
    if sem_face:
        vizinhos = unary_union(list(novos.values()))
        for k, pts in alinhar(sem_face, ruas, proj).items():
            pol = Polygon([proj.m(*p) for p in pts]).buffer(0).difference(vizinhos)
            if not pol.is_empty:
                novos[k] = max(getattr(pol, "geoms", [pol]), key=lambda g: g.area)
    return {k: [proj.ll(x, y) for x, y in list(p.simplify(0.2).exterior.coords)[:-1]] for k, p in novos.items()}


def _contorno_latlng(pol, proj):
    if pol.geom_type != "Polygon":
        pol = max(pol.geoms, key=lambda g: g.area)  # shortcut: multipolígono vira a maior parte; ajuste no app (Plano 2)
    pol = pol.simplify(2)
    return [[round(v, 6) for v in proj.ll(x, y)] for x, y in list(pol.exterior.coords)[:-1]]


def gerar(config_path):
    import datetime, json, os
    from shapely.geometry import Polygon
    raiz = os.path.dirname(os.path.dirname(os.path.dirname(os.path.abspath(config_path))))
    with open(config_path, encoding="utf-8") as f:
        cfg = json.load(f)
    b = cfg["bairro"]
    bid = "b" + b["codigo"]
    ruas = baixar_ruas(cfg["bbox"], os.path.join(raiz, cfg["cache"]))
    s, w, n, e = cfg["bbox"]
    proj = Projecao((s + n) / 2, (w + e) / 2)
    pares = []
    for c in cfg["controle"]:
        latlng = cruzamento(ruas, c["a"], c["b"], proj)
        pares.append((tuple(c["pdf"]), latlng))
    A, res = ajustar_afim(pares)
    rotulos = ler_rotulos(os.path.join(raiz, cfg["pdf"]))  # o PDF fica fora do git (.gitignore)
    rot_m = [{**r, **dict(zip("xy", proj.m(*aplicar_afim(A, r["x"], r["y"]))))} for r in rotulos]
    contornos = atribuir(faces(ruas, proj), rot_m, cfg.get("dist_max", 250))
    manuais = {}  # contornos demarcados no app e alinhados às ruas (alinhar_manuais) valem mais que os calculados
    if cfg.get("manuais") and os.path.exists(os.path.join(raiz, cfg["manuais"])):
        with open(os.path.join(raiz, cfg["manuais"]), encoding="utf-8") as f:
            manuais = json.load(f)
    qs = []
    for r in rotulos:
        pol = contornos.get(r["num"])
        cont = manuais.get(r["num"]) or (_contorno_latlng(pol, proj) if pol is not None else None)
        # ruas calculadas sobre o mesmo contorno que vai para o app
        qs.append({"id": f"{bid}-q{r['num']}", "bairroId": bid, "num": r["num"], "imoveisCroqui": r["imoveis"], "contorno": cont,
                   "ruas": ruas_do_quarteirao(Polygon([proj.m(*v) for v in cont]), ruas, proj) if cont else []})
    qs.sort(key=lambda q: [int(p) for p in q["num"].split("_")])
    pacote = {"app": "campo-ace", "tipo": "bairro", "versao": 1,
              "gerado": datetime.datetime.now(datetime.timezone.utc).isoformat(timespec="seconds"),
              "bairro": {"id": bid, **b,
                         "ruasGeo": [{"nome": r["nome"], "linha": [[round(a, 6), round(o, 6)] for a, o in r["coords"]]} for r in ruas]},
              "quarteiroes": qs}
    saida = os.path.join(raiz, cfg["saida"])
    os.makedirs(os.path.dirname(saida), exist_ok=True)
    with open(saida, "w", encoding="utf-8") as f:
        json.dump(pacote, f, ensure_ascii=False, separators=(",", ":"))
    _preview(pacote, rot_m, proj, os.path.join(raiz, "tools/croqui/out/preview.html"))
    sem = [q["num"] for q in qs if not q["contorno"]]
    print("resíduos (m):", ", ".join(f"{c['a']}×{c['b']}: {r:.0f}" for c, r in zip(cfg["controle"], res)))
    print(f"quarteirões: {len(qs)} · com contorno: {len(qs) - len(sem)} · sem contorno: {sem}")
    return pacote


def _preview(pacote, rot_m, proj, caminho):
    import json, os
    os.makedirs(os.path.dirname(caminho), exist_ok=True)
    pontos = [{"num": r["num"], "ll": proj.ll(r["x"], r["y"])} for r in rot_m]
    html = f"""<!DOCTYPE html><meta charset="utf-8"><title>Prévia {pacote['bairro']['nome']}</title>
<link rel="stylesheet" href="https://unpkg.com/leaflet@1.9.4/dist/leaflet.css">
<style>html,body,#m{{height:100%;margin:0}} .n{{font:bold 13px sans-serif;color:#000;background:#ff0a;border:0;box-shadow:none}}</style>
<div id="m"></div><script src="https://unpkg.com/leaflet@1.9.4/dist/leaflet.js"></script><script>
const P={json.dumps(pacote, ensure_ascii=False)}, R={json.dumps(pontos)};
const m=L.map('m'); L.tileLayer('https://tile.openstreetmap.org/{{z}}/{{x}}/{{y}}.png',{{maxZoom:19}}).addTo(m);
const g=L.featureGroup().addTo(m);
for(const q of P.quarteiroes) if(q.contorno) L.polygon(q.contorno,{{color:'#c00',weight:2,fillOpacity:.08}}).bindTooltip(q.num+' / '+(q.imoveisCroqui??'?')+'<br>'+q.ruas.join(', ')).addTo(g);
for(const r of R) L.marker(r.ll,{{icon:L.divIcon({{className:'n',html:r.num,iconSize:null}})}}).addTo(g);
m.fitBounds(g.getBounds());
</script>"""
    with open(caminho, "w", encoding="utf-8") as f:
        f.write(html)


if __name__ == "__main__":
    import sys
    gerar(sys.argv[1])


def alinhar_manuais(config_path, quarteiroes_json):
    """Recebe os quarteirões exportados do app (lista com num e contorno), alinha todos às ruas e grava em cfg["manuais"].
    Depois rode gerar() para refazer o arquivo do bairro."""
    import json, os
    raiz = os.path.dirname(os.path.dirname(os.path.dirname(os.path.abspath(config_path))))
    with open(config_path, encoding="utf-8") as f:
        cfg = json.load(f)
    with open(quarteiroes_json, encoding="utf-8") as f:
        qs = {q["num"]: [tuple(p) for p in q["contorno"]] for q in json.load(f) if q.get("contorno")}
    s, w, n, e = cfg["bbox"]
    proj = Projecao((s + n) / 2, (w + e) / 2)
    ruas = baixar_ruas(cfg["bbox"], os.path.join(raiz, cfg["cache"]))
    novos = encaixar(qs, ruas, proj)
    from shapely.geometry import Polygon
    saida = {}
    for num, pts in novos.items():
        pts = [(round(a, 7), round(o, 7)) for a, o in pts]
        pol = Polygon([proj.m(*p) for p in pts]) if len(pts) > 2 else None
        if pol is not None and not pol.is_valid:  # ponta quase encostando: conserta a forma
            pol = pol.buffer(0)
            pol = max(getattr(pol, "geoms", [pol]), key=lambda g: g.area)
            pts = [tuple(round(c, 7) for c in proj.ll(x, y)) for x, y in list(pol.exterior.coords)[:-1]]
            pol = Polygon([proj.m(*p) for p in pts])
        if pol is None or not pol.is_valid:  # não deu para encaixar: fica o desenho original
            print("mantido sem alinhar (contorno ficaria inválido):", num)
            pts = qs[num]
        saida[num] = [list(p) for p in pts]
    with open(os.path.join(raiz, cfg["manuais"]), "w", encoding="utf-8") as f:
        json.dump(saida, f, ensure_ascii=False, separators=(",", ":"))
    return qs, saida

import sys, os
sys.path.insert(0, os.path.dirname(__file__))
from croqui import parse_rotulo, ajustar_afim, aplicar_afim, Projecao


def test_parse_rotulo():
    assert parse_rotulo("37/492") == ("37", 492)
    assert parse_rotulo("40_1/?") == ("40_1", None)
    assert parse_rotulo("GUIA") is None


def test_afim_recupera_transformacao():
    real = lambda x, y: (-29.70 + 2e-5 * y + 1e-6 * x, -51.13 + 3e-5 * x)
    pares = [((x, y), real(x, y)) for x, y in [(0, 0), (500, 0), (0, 800), (500, 800), (250, 400)]]
    A, res = ajustar_afim(pares)
    assert max(res) < 0.5
    assert abs(aplicar_afim(A, 100, 100)[0] - real(100, 100)[0]) < 1e-7


def test_projecao_ida_e_volta():
    p = Projecao(-29.7, -51.13)
    lat, lng = p.ll(*p.m(-29.71, -51.12))
    assert abs(lat + 29.71) < 1e-9 and abs(lng + 51.12) < 1e-9


from shapely.geometry import box
from croqui import atribuir, ruas_do_quarteirao, cruzamento


def test_atribuir_une_faces_ao_rotulo_mais_proximo():
    a, b, longe = box(0, 0, 100, 100), box(100, 0, 200, 100), box(2000, 0, 2100, 100)
    r = atribuir([a, b, longe], [{"num": "37", "x": 50, "y": 50}])
    assert set(r) == {"37"} and abs(r["37"].area - 20000) < 1


def test_face_com_dois_rotulos_e_dividida():
    r = atribuir([box(0, 0, 200, 100)], [{"num": "9", "x": 50, "y": 50}, {"num": "10", "x": 150, "y": 50}])
    assert set(r) == {"9", "10"}
    assert abs(r["9"].area - 10000) < 1 and abs(r["10"].area - 10000) < 1


def test_ruas_do_quarteirao():
    p = Projecao(-29.7, -51.13)
    q = box(0, 0, 100, 100)
    ruas = [{"nome": "Perto", "coords": [p.ll(-10, -5), p.ll(110, -5)]},
            {"nome": "Longe", "coords": [p.ll(-10, 300), p.ll(110, 300)]}]
    assert ruas_do_quarteirao(q, ruas, p) == ["Perto"]


def test_cruzamento():
    p = Projecao(-29.7, -51.13)
    ruas = [{"nome": "A", "coords": [p.ll(0, -50), p.ll(0, 50)]}, {"nome": "B", "coords": [p.ll(-50, 0), p.ll(50, 0)]}]
    lat, lng = cruzamento(ruas, "A", "B", p)
    assert abs(lat + 29.7) < 1e-6 and abs(lng + 51.13) < 1e-6


def test_rua_de_esquina_nao_entra_no_quarteirao():
    from shapely.geometry import Polygon
    from croqui import ruas_do_quarteirao
    proj = Projecao(0, 0)
    ll = lambda x, y: proj.ll(x, y)
    lado = lambda nome, *pts: {"nome": nome, "coords": [ll(*p) for p in pts]}
    ruas = [lado("Norte", (0, 100), (100, 100)), lado("Sul", (0, 0), (100, 0)),
            lado("Leste", (100, 0), (100, 100)), lado("Oeste", (0, 0), (0, 100)),
            lado("Esquina", (100, 100), (160, 160)),  # sai da esquina na diagonal
            lado("Continua", (100, 100), (100, 180))]  # continua reto além da esquina: só encosta na ponta
    pol = Polygon([(0, 0), (100, 0), (100, 100), (0, 100)])
    assert ruas_do_quarteirao(pol, ruas, proj) == ["Leste", "Norte", "Oeste", "Sul"]


def test_alinhar_encaixa_cantos_nas_ruas_e_divisas():
    from croqui import alinhar
    proj = Projecao(0, 0)
    ll = lambda x, y: proj.ll(x, y)
    rua = lambda nome, *pts: {"nome": nome, "coords": [ll(*p) for p in pts]}
    ruas = [rua("H0", (-50, 0), (250, 0)), rua("H1", (-50, 100), (250, 100)),
            rua("V0", (0, -50), (0, 150)), rua("V2", (200, -50), (200, 150))]
    # A: cantos a 5–7 m dos cruzamentos; lado direito é uma divisa interna (sem rua) em x≈100
    a = [ll(5, 4), ll(101, -3), ll(99, 103), ll(-4, 96)]
    # B: vizinho; a divisa em x=102 (2 m do A) deve virar o mesmo ponto
    b = [ll(102, -2), ll(196, 5), ll(204, 97), ll(102, 101)]
    longe = [ll(400, 400), ll(430, 400), ll(430, 430)]
    r = alinhar({"A": a, "B": b, "L": longe}, ruas, proj)
    m = {k: [tuple(round(c) for c in proj.m(*p)) for p in v] for k, v in r.items()}
    assert m["A"][0] == (0, 0) and m["A"][3] == (0, 100)          # cantos no cruzamento
    assert m["B"][1] == (200, 0) and m["B"][2] == (200, 100)
    assert m["A"][1] == m["B"][0] and m["A"][1][1] == 0            # divisa igual e em cima da rua H0
    assert m["A"][2] == m["B"][3] and m["A"][2][1] == 100
    assert m["L"] == [(400, 400), (430, 400), (430, 430)]          # longe de rua: fica onde está


def test_encaixar_usa_as_faces_das_ruas_e_reparte_a_face_dividida():
    from croqui import encaixar
    from shapely.geometry import Polygon
    proj = Projecao(0, 0)
    ll = lambda x, y: proj.ll(x, y)
    rua = lambda nome, *pts: {"nome": nome, "coords": [ll(*p) for p in pts]}
    ruas = [rua("H0", (-50, 0), (350, 0)), rua("H1", (-50, 100), (350, 100)),
            rua("V0", (0, -50), (0, 150)), rua("V2", (200, -50), (200, 150)), rua("V3", (300, -50), (300, 150))]
    # A e B dividem a face 0..200 (divisa sem rua, desenhada com folga de 10 m); C cobre a face 200..300 com erro de 12 m
    a = [ll(8, 9), ll(95, 6), ll(96, 92), ll(10, 90)]
    b = [ll(105, 7), ll(190, 10), ll(192, 93), ll(104, 94)]
    c = [ll(212, -10), ll(288, 12), ll(310, 88), ll(205, 112)]
    r = encaixar({"A": a, "B": b, "C": c}, ruas, proj)
    p = {k: Polygon([proj.m(*q) for q in v]) for k, v in r.items()}
    assert p["C"].symmetric_difference(Polygon([(200, 0), (300, 0), (300, 100), (200, 100)])).area < 1
    assert p["A"].union(p["B"]).symmetric_difference(Polygon([(0, 0), (200, 0), (200, 100), (0, 100)])).area < 30
    assert p["A"].intersection(p["B"]).area < 30 and p["A"].area > 8000 and p["B"].area > 8000

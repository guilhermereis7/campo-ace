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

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
        r = parse_rotulo(texto)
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

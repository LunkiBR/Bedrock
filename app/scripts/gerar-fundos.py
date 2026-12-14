"""Gera os fundos de arte do painel (src/renderer/public/arte/<forma>-<cor>.webp) com o gerador de braille do Bedrock.

Uma peça por cor de entidade (os matizes de HUE em src/contrato/base.ts, lidos de lá para não divergir) mais a da marca:
a órbita (faixa no topo do painel, uma por cor, para a transição de cor ao abrir uma entidade) e as nuvens da marca (Início vazio).
Todas têm o mesmo desenho: só o matiz muda, então a troca de uma para outra é só a cor se dissolvendo.
Precisa de Node, de Edge ou Chrome (o gerador tira o PNG com ele) e de Pillow.
Uso: python scripts/gerar-fundos.py [--claro] [cor ...]   (sem argumento, gera todas, no escuro e no claro)
"""

import math
import os
import re
import subprocess
import sys
import tempfile
from pathlib import Path

from PIL import Image

APP = Path(__file__).resolve().parents[1]
GERADOR = APP.parent / "design" / "identidade" / "arte" / "braille-art.mjs"
SAIDA = APP / "src" / "renderer" / "public" / "arte"
MARCA = 285  # o matiz do roxo do Bedrock, o mesmo da identidade

bloco = re.search(r"export const HUE = \{(.*?)\}", (APP / "src" / "contrato" / "base.ts").read_text(encoding="utf-8"), re.S)
HUE = {nome: int(h) for nome, h in re.findall(r"(\w+): (\d+)", bloco.group(1))}
HUE["marca"] = MARCA

# (forma, cor, opacidade): a órbita em todas as cores, as nuvens só na marca. Cada uma no escuro e no claro (sufixo -clara).
BASE = [("orbita", cor, 0.7) for cor in HUE] + [("nuvens", "marca", 0.6)]
OP_CLARA = {"orbita": 0.42, "nuvens": 0.36}
PECAS = [(f, c, o, "dark") for f, c, o in BASE] + [(f, c, OP_CLARA[f], "light") for f, c, _ in BASE]

NAVEGADORES = [
    os.environ.get("BROWSER"),
    r"C:\Program Files (x86)\Microsoft\Edge\Application\msedge.exe",
    r"C:\Program Files\Microsoft\Edge\Application\msedge.exe",
    r"C:\Program Files\Google\Chrome\Application\chrome.exe",
    "/Applications/Google Chrome.app/Contents/MacOS/Google Chrome",
    "/Applications/Microsoft Edge.app/Contents/MacOS/Microsoft Edge",
    "/usr/bin/google-chrome",
    "/usr/bin/chromium",
    "/usr/bin/chromium-browser",
    "/usr/bin/microsoft-edge",
]


def _linear(L: float, C: float, Hh: float) -> tuple[float, float, float]:
    a = C * math.cos(math.radians(Hh))
    b = C * math.sin(math.radians(Hh))
    l = (L + 0.3963377774 * a + 0.2158037573 * b) ** 3
    m = (L - 0.1055613458 * a - 0.0638541728 * b) ** 3
    s = (L - 0.0894841775 * a - 1.291485548 * b) ** 3
    return (
        4.0767416621 * l - 3.3077115913 * m + 0.2309699292 * s,
        -1.2684380046 * l + 2.6097574011 * m - 0.3413193965 * s,
        -0.0041960863 * l - 0.7034186147 * m + 1.707614701 * s,
    )


def _srgb_hex(L: float, C: float, Hh: float) -> str:
    def comp(v: float) -> int:
        v = max(0.0, min(1.0, v))
        s = 12.92 * v if v <= 0.0031308 else 1.055 * (v ** (1 / 2.4)) - 0.055
        return round(max(0.0, min(1.0, s)) * 255)

    r, g, b = _linear(L, C, Hh)
    return f"#{comp(r):02x}{comp(g):02x}{comp(b):02x}"


def _oklch_fit(L: float, C: float, Hh: float) -> str:
    fits = lambda c: all(-0.0005 <= v <= 1.0005 for v in _linear(L, c, Hh))
    if fits(C):
        return _srgb_hex(L, C, Hh)
    lo, hi = 0.0, C
    for _ in range(14):
        mid = (lo + hi) / 2
        if fits(mid):
            lo = mid
        else:
            hi = mid
    return _srgb_hex(L, lo, Hh)


def paleta_clara(h: int) -> list[str]:
    degraus = [(0.82, 0.06, h - 32), (0.74, 0.09, h - 12), (0.66, 0.11, h + 8), (0.58, 0.12, h + 24), (0.50, 0.11, h + 14)]
    return [_oklch_fit(L, C, Hh) for L, C, Hh in degraus]


def achar_navegador() -> str:
    for c in NAVEGADORES:
        if c and Path(c).exists():
            return c
    raise RuntimeError("Precisa de Edge, Chrome ou Chromium (ou BROWSER=caminho)")


def rasterizar_svg(svg_texto: str, png: Path, pasta: Path, largura: int = 2400, altura: int = 1500) -> None:
    navegador = achar_navegador()
    pagina = pasta / "raster.html"
    perfil = pasta / "perfil"
    pagina.write_text(
        f"<!doctype html><meta charset='utf-8'><style>html,body{{margin:0;background:transparent}}svg{{display:block;width:{largura}px;height:{altura}px}}</style>{svg_texto}",
        encoding="utf-8",
    )
    subprocess.run(
        [
            navegador,
            "--headless=new",
            "--disable-gpu",
            "--no-first-run",
            "--hide-scrollbars",
            "--default-background-color=00000000",
            f"--user-data-dir={perfil}",
            f"--window-size={largura},{altura}",
            f"--screenshot={png}",
            pagina.resolve().as_uri(),
        ],
        check=True,
        capture_output=True,
        timeout=60,
    )


def gerar(forma: str, cor: str, opacidade: float, modo: str, pasta: Path) -> None:
    svg, png = pasta / "a.svg", pasta / "a.png"
    SAIDA.mkdir(parents=True, exist_ok=True)
    destino = SAIDA / f"{forma}-{cor}{'-clara' if modo == 'light' else ''}.webp"

    if modo == "light":
        # No claro usamos 400 colunas em 2400x1500 (6 px exatos por coluna) e paleta clara limpa para evitar moire e arco cinza.
        subprocess.run(
            ["node", str(GERADOR), "--hue", str(HUE[cor]), "--shape", forma, "--center", "none", "--columns", "400",
             "--width", "1600", "--height", "1000", "--chroma", "1", "--gain", "0.78", "--mode", "light",
             "--opacity", str(opacidade), "--out", str(svg)],
            check=True, capture_output=True,
        )
        cores = iter(paleta_clara(HUE[cor]))
        svg_txt = re.sub(r'<g fill="#[0-9a-fA-F]{6}">', lambda _: f'<g fill="{next(cores)}">', svg.read_text(encoding="utf-8"), count=5)
        rasterizar_svg(svg_txt, png, pasta, 2400, 1500)
        im = Image.open(png).convert("RGBA")
        im.save(destino, "WEBP", quality=84, method=6)
        if destino.stat().st_size > 250 * 1024:
            im.convert("RGBa").resize((1600, 1000), Image.LANCZOS).convert("RGBA").save(destino, "WEBP", quality=84, method=6)
    else:
        subprocess.run(
            ["node", str(GERADOR), "--hue", str(HUE[cor]), "--shape", forma, "--center", "none", "--columns", "800", "--png-width", "1400",
             "--chroma", "1", "--mode", modo, "--opacity", str(opacidade), "--out", str(svg), "--png", str(png)],
            check=True, capture_output=True,
        )
        Image.open(png).convert("RGBA").save(destino, "WEBP", quality=72, method=6)

    print(f"{destino.name}: {destino.stat().st_size // 1024} KB")


if __name__ == "__main__":
    so_claro = "--claro" in sys.argv[1:]
    pedidas = [a for a in sys.argv[1:] if a != "--claro"]
    with tempfile.TemporaryDirectory() as t:
        for forma, cor, opacidade, modo in PECAS:
            if so_claro and modo != "light":
                continue
            if not pedidas or cor in pedidas:
                gerar(forma, cor, opacidade, modo, Path(t))

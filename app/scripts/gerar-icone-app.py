"""Gera o ícone do app (build/icon.png, build/icon-mac.png, build/icon.ico e resources/icone.png) a partir da exportação do Figma.

O Figma ("Bedrock - identidade", página Ícone do app, nó 4:21) exporta o ícone com os cantos contínuos sobre um chão
cinza opaco. Aqui o cinza vira transparência: cada pixel da borda é uma mistura do roxo do fundo com o cinza, e a
proporção da mistura é o alfa. Assim a máscara é exatamente a do Figma (raio de 22,37% e suavização de 60%).
Uso: python scripts/gerar-icone-app.py <exportacao-1024.png>
"""

import sys
from pathlib import Path

from PIL import Image

RAIZ = Path(__file__).resolve().parent.parent
CINZA = (41, 41, 51)
FAIXA = 250
# No Windows o ícone não encosta na borda: uma margem de 6% em cada lado, como os vizinhos na barra de tarefas.
MARGEM = 0.06
# No Mac a Apple desenha o ícone em 824 dos 1024 px: sem essa margem ele fica maior que os vizinhos no Dock.
LADO_MAC = 824
TAMANHOS_ICO = [16, 20, 24, 32, 40, 48, 64, 96, 128, 256]


def sem_chao(im: Image.Image) -> Image.Image:
    im = im.convert("RGBA")
    w, h = im.size
    roxo = im.getpixel((w // 2, h // 12))[:3]
    canal = max(range(3), key=lambda c: abs(CINZA[c] - roxo[c]))
    px = im.load()
    for y in range(h):
        for x in range(w):
            # Só a faixa da borda: o "b" (branco, fora da mistura roxo e cinza) fica a mais de 250 px de todas as bordas.
            if min(x, y, w - 1 - x, h - 1 - y) >= FAIXA:
                continue
            r, g, b, _ = px[x, y]
            a = (CINZA[canal] - (r, g, b)[canal]) / (CINZA[canal] - roxo[canal])
            a = max(0.0, min(1.0, a))
            if a < 1.0:
                # Só a borda do fundo é mistura; a cor dela é o roxo puro.
                px[x, y] = (*roxo, round(a * 255))
    return im


def com_margem(icone: Image.Image, lado: int) -> Image.Image:
    tela = Image.new("RGBA", (1024, 1024), (0, 0, 0, 0))
    tela.paste(icone.resize((lado, lado), Image.LANCZOS), ((1024 - lado) // 2,) * 2)
    return tela


def main() -> None:
    origem = Image.open(sys.argv[1])
    assert origem.size == (1024, 1024), origem.size
    icone = sem_chao(origem)
    # Os cantos têm de ficar transparentes e o centro, opaco.
    # O "b" e o fundo dentro da faixa também.
    assert icone.getpixel((0, 0))[3] == 0 and icone.getpixel((512, 512))[3] == 255 and icone.getpixel((420, 600)) == (*icone.getpixel((420, 600))[:3], 255)
    assert all(icone.getpixel((x, y))[3] == 255 for x in range(FAIXA, 1024 - FAIXA, 7) for y in range(FAIXA, 1024 - FAIXA, 7))

    tela = com_margem(icone, round(1024 * (1 - 2 * MARGEM)))

    (RAIZ / "build").mkdir(exist_ok=True)
    (RAIZ / "resources").mkdir(exist_ok=True)
    icone.save(RAIZ / "build" / "icon.png")
    com_margem(icone, LADO_MAC).save(RAIZ / "build" / "icon-mac.png")
    # Cada tamanho reduzido com alfa pré-multiplicado: sem isso o fundo fica translúcido nos tamanhos pequenos.
    reduzir = lambda t: tela.convert("RGBa").resize((t, t), Image.LANCZOS).convert("RGBA")
    quadros = [reduzir(t) for t in sorted(TAMANHOS_ICO, reverse=True)]
    quadros[0].save(RAIZ / "build" / "icon.ico", sizes=[q.size for q in quadros], append_images=quadros[1:])
    quadros[0].save(RAIZ / "resources" / "icone.png")
    print("ok")


if __name__ == "__main__":
    main()

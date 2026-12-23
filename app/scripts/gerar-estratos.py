"""Gera as artes de rocha do app (src/renderer/public/arte/estratos-*.webp) a partir das fotos em design/interface/arte.

Cada arte sai como máscara: só o canal alfa, sem cor. O CSS pinta por ela com o matiz da entidade, nos dois temas,
então um arquivo só serve a todas as cores (antes eram dez por tema).
O alfa é o quanto cada ponto é mais escuro que o papel em volta: o fundo cinza da foto some e ficam só os veios e a sombra deles.
Precisa de Pillow. Uso: python scripts/gerar-estratos.py
"""

from pathlib import Path

from PIL import Image, ImageChops, ImageFilter

APP = Path(__file__).resolve().parents[1]
FOTOS = APP.parent / "design" / "interface" / "arte"
SAIDA = APP / "src" / "renderer" / "public" / "arte"

# (nome, largura, força do traço): o arco é a faixa do alto das telas e das capas dos projetos; o morro, o canto do Início vazio e da entrada.
PECAS = [("arco", 1920, 2.6), ("morro", 1920, 2.6)]


def mascara(foto: Path, largura: int, forca: float) -> Image.Image:
    im = Image.open(foto).convert("L")
    im = im.resize((largura, round(im.height * largura / im.width)), Image.LANCZOS)
    # O papel: o mais claro em volta de cada ponto, bem desfocado.
    papel = im.resize((im.width // 8, im.height // 8), Image.BOX).filter(ImageFilter.MaxFilter(9)).filter(ImageFilter.GaussianBlur(7)).resize(im.size, Image.BICUBIC)
    alfa = ImageChops.subtract(papel, im).point(lambda v: min(255, max(0, round((v - 3) * forca))))
    saida = Image.new("RGBA", im.size, (0, 0, 0, 0))
    saida.putalpha(alfa)
    return saida


if __name__ == "__main__":
    SAIDA.mkdir(parents=True, exist_ok=True)
    for nome, largura, forca in PECAS:
        destino = SAIDA / f"estratos-{nome}.webp"
        mascara(FOTOS / f"estratos-{nome}.jpg", largura, forca).save(destino, "WEBP", quality=60, alpha_quality=70, method=6, exact=False)
        print(f"{destino.name}: {destino.stat().st_size // 1024} KB")

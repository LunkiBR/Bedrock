"""Páginas de um arquivo como imagens: PDF renderizado a 144 DPI (como o cartão do modelo recomenda) ou a própria imagem."""

from __future__ import annotations

import io
from collections.abc import Callable

from PIL import Image

LIMITE_BYTES = 200 * 1024 * 1024
LIMITE_PAGINAS = 2000
DPI = 144


def abrir_paginas(dados: bytes, mime: str, nome: str) -> list[Callable[[], Image.Image]]:
    """Devolve uma função por página, que renderiza só quando chamada (um PDF grande não vai inteiro para a memória)."""
    if dados[:5] == b"%PDF-" or mime == "application/pdf" or nome.lower().endswith(".pdf"):
        import pypdfium2 as pdfium

        try:
            pdf = pdfium.PdfDocument(dados)
        except pdfium.PdfiumError as e:
            raise ValueError("PDF ilegível: " + str(e)) from e
        total = len(pdf)
        if total > LIMITE_PAGINAS:
            raise ValueError(f"PDF com {total} páginas; o limite é {LIMITE_PAGINAS}.")

        def pagina(i: int) -> Callable[[], Image.Image]:
            return lambda: pdf[i].render(scale=DPI / 72).to_pil().convert("RGB")

        return [pagina(i) for i in range(total)]
    try:
        imagem = Image.open(io.BytesIO(dados))
        imagem.load()
    except Exception as e:  # PIL levanta vários tipos para arquivo que não é imagem
        raise ValueError("Não é um PDF nem uma imagem que eu leia.") from e
    rgb = imagem.convert("RGB")
    return [lambda: rgb]


def escolher_paginas(total: int, pedido: str | None) -> list[int]:
    """'2' ou '1,3' (base 1). Sem pedido, todas."""
    if not pedido or not pedido.strip():
        return list(range(1, total + 1))
    escolhidas: list[int] = []
    for parte in pedido.split(","):
        parte = parte.strip()
        if not parte.isdigit():
            raise ValueError(f"Página inválida: {parte!r}.")
        n = int(parte)
        if not 1 <= n <= total:
            raise ValueError(f"Página {n} fora do arquivo (1 a {total}).")
        if n not in escolhidas:
            escolhidas.append(n)
    return escolhidas

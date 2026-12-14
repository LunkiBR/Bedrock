"""O contrato do leitor com o app, com um modelo falso que responde DocLang de verdade (sem baixar o Granite-Docling)."""

import io

import pypdfium2 as pdfium
import pytest
from fastapi.testclient import TestClient
from PIL import Image

from leitor.app import criar_app, doclang_para_markdown
from leitor.paginas import escolher_paginas

DOCLANG = '<doclang version="0.10">\n  <heading level="2">Contrato de serviço</heading>\n  <text>O prazo é de trinta dias.</text>\n</doclang>'


class Falso:
    nome = "falso"
    dispositivo = "teste"

    def __init__(self) -> None:
        self.tamanhos: list[tuple[int, int]] = []

    def ler(self, imagem: Image.Image) -> str:
        self.tamanhos.append(imagem.size)
        return DOCLANG


def pdf(paginas: int) -> bytes:
    doc = pdfium.PdfDocument.new()
    for _ in range(paginas):
        doc.new_page(612, 792)
    saida = io.BytesIO()
    doc.save(saida)
    return saida.getvalue()


def png() -> bytes:
    saida = io.BytesIO()
    Image.new("RGB", (800, 1000), "white").save(saida, format="PNG")
    return saida.getvalue()


@pytest.fixture
def modelo() -> Falso:
    return Falso()


@pytest.fixture
def cliente(modelo: Falso) -> TestClient:
    return TestClient(criar_app(modelo))


def test_doclang_vira_markdown() -> None:
    assert doclang_para_markdown(DOCLANG) == "## Contrato de serviço\n\nO prazo é de trinta dias."
    assert doclang_para_markdown("<doclang></doclang>") == ""


def test_saude(cliente: TestClient) -> None:
    assert cliente.get("/saude").json() == {"modelo": "falso", "dispositivo": "teste", "pronto": True}


def test_le_so_a_pagina_pedida_do_pdf_a_144_dpi(cliente: TestClient, modelo: Falso) -> None:
    r = cliente.post("/ler", files={"arquivo": ("c.pdf", pdf(3), "application/pdf")}, data={"paginas": "2"})
    assert r.status_code == 200
    corpo = r.json()
    assert [p["numero"] for p in corpo["paginas"]] == [2]
    assert corpo["paginas"][0]["markdown"].startswith("## Contrato de serviço")
    # Carta (612 x 792 pt) a 144 DPI: 1224 x 1584 px.
    assert modelo.tamanhos == [(1224, 1584)]


def test_sem_paginas_le_todas(cliente: TestClient) -> None:
    r = cliente.post("/ler", files={"arquivo": ("c.pdf", pdf(2), "application/pdf")})
    assert [p["numero"] for p in r.json()["paginas"]] == [1, 2]


def test_imagem(cliente: TestClient, modelo: Falso) -> None:
    r = cliente.post("/ler", files={"arquivo": ("quadro.png", png(), "image/png")})
    assert r.status_code == 200
    assert r.json()["paginas"][0]["numero"] == 1
    assert modelo.tamanhos == [(800, 1000)]


def test_recusa_o_que_nao_le(cliente: TestClient) -> None:
    r = cliente.post("/ler", files={"arquivo": ("x.xlsx", b"PK\x03\x04", "application/octet-stream")})
    assert r.status_code == 422
    r = cliente.post("/ler", files={"arquivo": ("c.pdf", pdf(1), "application/pdf")}, data={"paginas": "5"})
    assert r.status_code == 422


def test_escolher_paginas() -> None:
    assert escolher_paginas(3, None) == [1, 2, 3]
    assert escolher_paginas(3, "3,1,3") == [3, 1]
    with pytest.raises(ValueError):
        escolher_paginas(3, "0")
    with pytest.raises(ValueError):
        escolher_paginas(3, "a")

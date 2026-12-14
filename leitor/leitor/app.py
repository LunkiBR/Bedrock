"""Leitor de documentos do Bedrock: PDF e imagem entram, Markdown sai, uma página por vez.

O modelo é o Granite-Docling v2 2B (ibm-granite/granite-docling-v2-2b), que lê a página como imagem e
escreve DocLang; o docling-core converte DocLang em Markdown.

Contrato com o app (app/src/main/ingestao.ts):
  GET  /saude -> {"modelo", "dispositivo", "pronto"}
  POST /ler   multipart: arquivo (PDF ou imagem), paginas (opcional, "2" ou "1,3")
              -> {"paginas": [{"numero", "markdown"}], "modelo", "segundos"}
"""

from __future__ import annotations

import threading
import time
from typing import Annotated

from fastapi import FastAPI, File, Form, HTTPException, UploadFile
from PIL import Image

from .modelo import Modelo, criar_modelo
from .paginas import LIMITE_BYTES, abrir_paginas, escolher_paginas

Image.MAX_IMAGE_PIXELS = 80_000_000  # contra imagem-bomba; uma página A4 a 144 DPI tem ~2 milhões


def criar_app(modelo: Modelo | None = None) -> FastAPI:
    app = FastAPI(title="Leitor do Bedrock", version="0.1.0")
    estado: dict[str, Modelo | None] = {"modelo": modelo}
    # Uma inferência por vez: o modelo ocupa a GPU (ou a CPU) inteira.
    trava = threading.Lock()

    def obter() -> Modelo:
        if estado["modelo"] is None:
            with trava:
                if estado["modelo"] is None:
                    estado["modelo"] = criar_modelo()
        m = estado["modelo"]
        assert m is not None
        return m

    if modelo is None:
        # Carrega já ao subir (o primeiro download leva minutos); /saude diz quando ficou pronto.
        threading.Thread(target=obter, daemon=True, name="carregar-modelo").start()

    @app.get("/saude")
    def saude() -> dict[str, object]:
        m = estado["modelo"]
        if m is None:
            from .modelo import descrever_config

            return {**descrever_config(), "pronto": False}
        return {"modelo": m.nome, "dispositivo": m.dispositivo, "pronto": True}

    @app.post("/ler")
    def ler(
        arquivo: Annotated[UploadFile, File()],
        paginas: Annotated[str | None, Form()] = None,
    ) -> dict[str, object]:
        dados = arquivo.file.read(LIMITE_BYTES + 1)
        if len(dados) > LIMITE_BYTES:
            raise HTTPException(413, "Arquivo maior que o limite do leitor.")
        inicio = time.monotonic()
        try:
            todas = abrir_paginas(dados, arquivo.content_type or "", arquivo.filename or "")
            escolhidas = escolher_paginas(len(todas), paginas)
        except ValueError as e:
            raise HTTPException(422, str(e)) from e
        m = obter()
        saida = []
        for n in escolhidas:
            imagem = todas[n - 1]()
            with trava:
                doclang = m.ler(imagem)
            saida.append({"numero": n, "markdown": doclang_para_markdown(doclang)})
        return {"paginas": saida, "modelo": m.nome, "segundos": round(time.monotonic() - inicio, 2)}

    return app


def doclang_para_markdown(doclang: str) -> str:
    texto = doclang.strip()
    if not texto or texto in ("<doclang></doclang>", "<doclang/>"):
        return ""
    from docling_core.transforms.deserializer.doclang import DocLangDocDeserializer

    documento = DocLangDocDeserializer().deserialize_str(texto)
    return documento.export_to_markdown().strip()


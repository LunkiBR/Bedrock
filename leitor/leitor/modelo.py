"""O modelo, por trás de uma interface pequena: uma imagem de página entra, DocLang sai.

Dois motores, escolhidos por LEITOR_MOTOR:
- "transformers" (padrão): o modelo carregado neste processo. CUDA se houver, senão MPS, senão CPU.
  Na CPU funciona, mas devagar (minutos por página densa); bfloat16 ocupa uns 6 GB de RAM.
- "openai": um servidor compatível com a API da OpenAI que já serve o modelo, como o vLLM no VPS
  (vllm serve ibm-granite/granite-docling-v2-2b ..., ~7 a 10 páginas por segundo numa H100).
  LEITOR_OPENAI_URL aponta para ele (ex.: http://127.0.0.1:8000).
"""

from __future__ import annotations

import base64
import io
import json
import os
import urllib.request
from typing import Protocol

from PIL import Image

MODELO_ID = os.environ.get("LEITOR_MODELO", "ibm-granite/granite-docling-v2-2b")
# O prompt padrão lê a página inteira. O cartão do modelo pede o texto exato.
PROMPT = "<doclang>"
MAX_TOKENS = int(os.environ.get("LEITOR_MAX_TOKENS", "16384"))


class Modelo(Protocol):
    nome: str
    dispositivo: str

    def ler(self, imagem: Image.Image) -> str: ...


def descrever_config() -> dict[str, str]:
    motor = os.environ.get("LEITOR_MOTOR", "transformers")
    return {"modelo": MODELO_ID, "dispositivo": motor if motor == "openai" else "a definir ao carregar"}


class ModeloTransformers:
    def __init__(self) -> None:
        import torch
        from transformers import AutoModelForImageTextToText, AutoProcessor

        if torch.cuda.is_available():
            self.dispositivo = "cuda"
        elif getattr(torch.backends, "mps", None) and torch.backends.mps.is_available():
            self.dispositivo = "mps"
        else:
            self.dispositivo = "cpu"
            torch.set_num_threads(int(os.environ.get("LEITOR_THREADS", str(os.cpu_count() or 4))))
        self._dtype = getattr(torch, os.environ.get("LEITOR_DTYPE", "bfloat16"))
        self._torch = torch
        self.nome = MODELO_ID
        self.processador = AutoProcessor.from_pretrained(MODELO_ID)
        self.modelo = AutoModelForImageTextToText.from_pretrained(MODELO_ID, dtype=self._dtype, device_map=self.dispositivo)
        self.modelo.eval()

    def ler(self, imagem: Image.Image) -> str:
        mensagens = [{"role": "user", "content": [{"type": "image", "image": imagem}, {"type": "text", "text": PROMPT}]}]
        entradas = self.processador.apply_chat_template(
            mensagens, add_generation_prompt=True, tokenize=True, return_dict=True, return_tensors="pt"
        ).to(self.modelo.device, dtype=self._dtype)
        with self._torch.inference_mode():
            saida = self.modelo.generate(**entradas, max_new_tokens=MAX_TOKENS, do_sample=False)
        # As tags do DocLang são tokens especiais: decodificar sem pular os especiais.
        texto = self.processador.decode(saida[0, entradas["input_ids"].shape[1] :], skip_special_tokens=False)
        return texto.removesuffix(self.processador.tokenizer.eos_token).strip()


class ModeloOpenAI:
    def __init__(self, url: str) -> None:
        self.url = url.rstrip("/") + "/v1/chat/completions"
        self.nome = MODELO_ID
        self.dispositivo = "servidor " + url

    def ler(self, imagem: Image.Image) -> str:
        png = io.BytesIO()
        imagem.save(png, format="PNG")
        corpo = {
            "model": MODELO_ID,
            "temperature": 0,
            "max_tokens": MAX_TOKENS,
            "skip_special_tokens": False,
            "messages": [
                {
                    "role": "user",
                    "content": [
                        {"type": "image_url", "image_url": {"url": "data:image/png;base64," + base64.b64encode(png.getvalue()).decode()}},
                        {"type": "text", "text": PROMPT},
                    ],
                }
            ],
        }
        pedido = urllib.request.Request(self.url, data=json.dumps(corpo).encode(), headers={"content-type": "application/json"})
        with urllib.request.urlopen(pedido, timeout=600) as r:  # noqa: S310 (URL vem da configuração do operador)
            resposta = json.load(r)
        return str(resposta["choices"][0]["message"]["content"]).strip()


def criar_modelo() -> Modelo:
    motor = os.environ.get("LEITOR_MOTOR", "transformers")
    if motor == "openai":
        url = os.environ.get("LEITOR_OPENAI_URL", "")
        if not url:
            raise RuntimeError("LEITOR_MOTOR=openai pede LEITOR_OPENAI_URL.")
        return ModeloOpenAI(url)
    if motor == "transformers":
        return ModeloTransformers()
    raise RuntimeError(f"LEITOR_MOTOR desconhecido: {motor!r}")

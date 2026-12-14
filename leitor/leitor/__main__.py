"""python -m leitor [--host 127.0.0.1] [--port 8765]. Por padrão só escuta na própria máquina."""

import argparse

import uvicorn

from .app import criar_app

if __name__ == "__main__":
    p = argparse.ArgumentParser(prog="leitor")
    p.add_argument("--host", default="127.0.0.1")
    p.add_argument("--port", type=int, default=8765)
    a = p.parse_args()
    uvicorn.run(criar_app(), host=a.host, port=a.port, workers=1)

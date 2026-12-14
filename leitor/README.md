# Leitor de documentos do Bedrock

O leitor transforma PDFs escaneados e imagens em Markdown com o Granite-Docling v2 2B (`ibm-granite/granite-docling-v2-2b`, Apache 2.0).
O app manda uma página por vez; o leitor renderiza a página a 144 DPI, o modelo escreve DocLang e o docling-core converte em Markdown.
PDFs com camada de texto não passam por aqui: o próprio app lê o texto na hora.

## Contrato

| Rota | Entrada | Saída |
|---|---|---|
| `GET /saude` | nada | `{ modelo, dispositivo, pronto }` |
| `POST /ler` | multipart `arquivo` (PDF ou imagem) e `paginas` opcional (`"2"` ou `"1,3"`) | `{ paginas: [{ numero, markdown }], modelo, segundos }` |

No app, o endereço vai em Configurações > Conexões > Leitor de documentos (ex.: `http://127.0.0.1:8765`).

## No PC

Funciona sem GPU NVIDIA, mas devagar: na CPU uma página densa leva minutos, e o modelo em bfloat16 ocupa uns 6 GB de RAM.
Serve para poucas páginas; para volume, use o VPS.

```powershell
cd leitor
python -m venv .venv
.venv\Scripts\python -m pip install -e ".[modelo]"
.venv\Scripts\python -m leitor
```

O primeiro início baixa o modelo (uns 5 GB) do Hugging Face; `/saude` diz `pronto: true` quando terminou.

## No VPS

Com GPU, o caminho rápido é o vLLM servindo o modelo e o leitor na frente dele (o cartão do modelo mede uns 7 a 10 páginas por segundo numa H100):

```bash
vllm serve ibm-granite/granite-docling-v2-2b --model-impl transformers --max-model-len 32768 --limit-mm-per-prompt '{"image": 1}'
LEITOR_MOTOR=openai LEITOR_OPENAI_URL=http://127.0.0.1:8000 python -m leitor
```

Sem GPU no VPS, o leitor roda igual ao do PC (`pip install -e ".[modelo]"`), com a mesma lentidão.
Há um `Dockerfile` para subir o leitor (motor `openai` por padrão, apontando para o vLLM).

O leitor escuta só em `127.0.0.1` e não tem login.
Para o app alcançar o VPS, use um túnel (SSH ou Tailscale) ou deixe-o atrás do servidor do Bedrock, que vai ter autenticação; não abra a porta para a internet.

## Variáveis

| Variável | Padrão | Para quê |
|---|---|---|
| `LEITOR_MOTOR` | `transformers` | `transformers` (modelo neste processo) ou `openai` (um vLLM ou outro servidor compatível) |
| `LEITOR_OPENAI_URL` | vazio | o servidor do motor `openai` |
| `LEITOR_DTYPE` | `bfloat16` | tipo dos pesos no motor `transformers` |
| `LEITOR_THREADS` | núcleos da CPU | threads na CPU |
| `LEITOR_MAX_TOKENS` | `16384` | limite de tokens por página |

## Testes

```powershell
.venv\Scripts\python -m pip install -e ".[teste]"
.venv\Scripts\python -m pytest
```

Os testes usam um modelo falso que responde DocLang de verdade, então rodam sem baixar o modelo.

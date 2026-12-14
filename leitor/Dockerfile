# Leitor na frente de um vLLM (motor openai). Para o modelo dentro do contêiner, troque para .[modelo] e uma imagem com CUDA.
FROM python:3.12-slim
WORKDIR /leitor
COPY pyproject.toml README.md ./
COPY leitor ./leitor
RUN pip install --no-cache-dir . && useradd --create-home leitor
USER leitor
ENV LEITOR_MOTOR=openai
EXPOSE 8765
CMD ["python", "-m", "leitor", "--host", "0.0.0.0", "--port", "8765"]

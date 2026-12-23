# O Bedrock na nuvem em uma imagem. O contexto é a raiz do repositório: docker build -f nuvem/Dockerfile .
FROM node:24-slim AS montagem
WORKDIR /app
# Sem isto, o onnxruntime baixa também a versão de placa de vídeo, de centenas de MB.
ENV ONNXRUNTIME_NODE_INSTALL_CUDA=skip
COPY mcp/package.json mcp/package-lock.json mcp/
RUN cd mcp && npm ci --omit=dev --no-audit --no-fund
# Do app, só as duas letras que o site usa, na versão do lock.
COPY app/package-lock.json /tmp/lock/
RUN mkdir -p /tmp/letras && cd /tmp/letras && npm init -y >/dev/null \
 && npm install --no-audit --no-fund $(node -p "const p=require('/tmp/lock/package-lock.json').packages; ['@fontsource-variable/atkinson-hyperlegible-next','@fontsource/gloock'].map(n=>n+'@'+p['node_modules/'+n].version).join(' ')") \
 && mkdir -p /app/app && mv node_modules /app/app/node_modules
COPY mcp mcp
COPY site site
COPY nuvem nuvem
COPY servicos/feedback/auth.mjs servicos/feedback/auth.mjs
COPY app/src/renderer/src/estilos app/src/renderer/src/estilos
# O modelo da busca por sentido vai dentro da imagem: o servidor não depende de baixar nada para subir.
ENV BEDROCK_MODEL_CACHE=/modelos
RUN node -e "import('./mcp/semantico.mjs').then(async m => { const s = m.criarSemantico({}); await s.embedConsulta('teste'); process.exit(0); })"

FROM node:24-slim
WORKDIR /app
COPY --from=montagem /app /app
COPY --from=montagem /modelos /modelos
RUN mkdir -p /dados && chown node:node /dados
ENV NODE_ENV=production PORT=8080 TZ=America/Sao_Paulo BEDROCK_MODEL_CACHE=/modelos \
    BEDROCK_PASTA=/dados/base BEDROCK_DADOS=/dados/nuvem BEDROCK_CONFIG=/dados/config BEDROCK_MODO=hibrido
USER node
EXPOSE 8080
# Enquanto lê a base inteira pela primeira vez, ele leva até 4 s para responder.
HEALTHCHECK --interval=30s --timeout=15s --start-period=30s --retries=3 \
  CMD ["node", "-e", "fetch('http://127.0.0.1:8080/saude').then(r => process.exit(r.ok ? 0 : 1), () => process.exit(1))"]
CMD ["node", "nuvem/servidor.mjs"]

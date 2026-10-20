# Imagem de produção do Serviço Certo (site + API no mesmo servidor)
FROM node:22-slim
WORKDIR /app

COPY backend/package.json backend/package-lock.json backend/
RUN cd backend && npm ci --omit=dev

COPY backend backend
COPY site site

ENV NODE_ENV=production \
    PORT=10000 \
    DB_PATH=/data/servico-certo.db \
    UPLOAD_DIR=/data/uploads

WORKDIR /app/backend
EXPOSE 10000
CMD ["node", "--disable-warning=ExperimentalWarning", "src/server.js"]

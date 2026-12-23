# Healix in one container: the website (public, on $PORT) and the API (private, on
# 127.0.0.1:5000). Build from the project root:
#   docker build -f deploy/render.Dockerfile -t healix .

FROM node:22-slim AS node

FROM node AS web-build
WORKDIR /app
COPY package.json package-lock.json ./
RUN npm ci
COPY app app
COPY public public
COPY react-router.config.ts tsconfig.json vite.config.ts ./
RUN npm run build && npm prune --omit=dev

FROM python:3.13-slim
# Node from the official image, so the website runs next to Python.
COPY --from=node /usr/local/bin/node /usr/local/bin/node
ENV NODE_ENV=production \
    PYTHONUNBUFFERED=1 \
    HEALIX_API_URL=http://127.0.0.1:5000
WORKDIR /app

COPY backend/requirements.txt backend/requirements.txt
RUN pip install --no-cache-dir -r backend/requirements.txt
COPY backend/ backend/

COPY package.json ./
COPY --from=web-build /app/node_modules node_modules
COPY --from=web-build /app/build build
COPY deploy/start.sh start.sh

RUN useradd --create-home healix
USER healix
EXPOSE 10000
CMD ["bash", "start.sh"]

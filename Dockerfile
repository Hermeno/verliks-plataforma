# DigitalOcean App Platform: a mesma compilação da Render (Node 24; dependências de dev para o vite build).
FROM node:24-slim
WORKDIR /app
COPY package.json package-lock.json ./
RUN npm ci --legacy-peer-deps --include=dev
COPY . .
RUN npm run build
ENV NODE_ENV=production
CMD ["node", "start.ts"]

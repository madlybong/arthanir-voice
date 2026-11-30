# Stage 1: Build static Vue 3 + Vite + Tailwind v4 bundle with Bun
FROM oven/bun:1-alpine AS builder
WORKDIR /app

COPY package.json bun.lock ./
RUN bun install --frozen-lockfile

COPY index.html tsconfig.json vite.config.ts ./
COPY src ./src
RUN bun --bun vite build

# Stage 2: Serve static SPA on port 3388 via lightweight Nginx
FROM nginx:1.27-alpine AS runtime
RUN rm -f /etc/nginx/conf.d/default.conf
COPY nginx.conf /etc/nginx/conf.d/default.conf
COPY --from=builder /app/dist /usr/share/nginx/html

EXPOSE 3388
CMD ["nginx", "-g", "daemon off;"]

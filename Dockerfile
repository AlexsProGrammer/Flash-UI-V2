FROM node:22-alpine AS builder

WORKDIR /app

# Install dependencies with pnpm using corepack.
COPY package.json pnpm-lock.yaml ./
RUN corepack enable && pnpm install --frozen-lockfile

# Build the static app. No key is needed, or allowed, at build time.
COPY . .
RUN pnpm build

FROM nginxinc/nginx-unprivileged:1.27-alpine AS runtime

# Use a writable app directory instead of removing protected default files.
WORKDIR /usr/share/nginx/html
COPY --from=builder /app/dist ./
COPY docker/nginx/default.conf.template /etc/nginx/templates/
COPY docker/nginx/security-headers.conf /etc/nginx/

# The key is passed when the container starts and filled into the template then.
# Empty here, so that the config is also valid without one.
ENV GEMINI_API_KEY="" \
    NGINX_ENVSUBST_FILTER="^(GEMINI_API_KEY|NGINX_LOCAL_RESOLVERS)$" \
    NGINX_ENTRYPOINT_LOCAL_RESOLVERS=1

EXPOSE 3000

HEALTHCHECK --interval=30s --timeout=5s --start-period=20s --retries=3 \
  CMD wget -q -O /dev/null http://127.0.0.1:3000 || exit 1

CMD ["nginx", "-g", "daemon off;"]

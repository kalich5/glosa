# Glosa server – build and run in one image.
FROM node:22-bookworm-slim AS build
WORKDIR /app
COPY package.json ./
# Only the packages the server needs (versions from package.json) – without Electron and React.
RUN node -e "const p=require('./package.json'),d={...p.dependencies,...p.devDependencies}; \
      const want=['hono','@hono/node-server','jose','esbuild','@anthropic-ai/sdk','gettext-parser']; \
      require('fs').writeFileSync('package.json',JSON.stringify({name:'glosa-server',private:true, \
      dependencies:Object.fromEntries(want.map(k=>[k,d[k]]))}))" \
 && npm install --ignore-scripts --no-audit --no-fund
COPY tsconfig.json ./
COPY src ./src
RUN npx esbuild src/server/main.ts --bundle --platform=node --target=node22 --format=cjs --outfile=dist/server.js

FROM node:22-bookworm-slim
# Claude Code (CLI) – Claude is called with the subscription through the token from `claude setup-token`.
# Verified version; newer: docker compose build --build-arg CLAUDE_CODE_VERSION=latest
ARG CLAUDE_CODE_VERSION=2.1.350
RUN npm install -g --no-audit --no-fund @anthropic-ai/claude-code@${CLAUDE_CODE_VERSION} \
 && npm cache clean --force
ENV DISABLE_AUTOUPDATER=1 \
    CLAUDE_CODE_DISABLE_NONESSENTIAL_TRAFFIC=1
ENV NODE_ENV=production \
    NODE_NO_WARNINGS=1 \
    GLOSA_DATA_DIR=/data \
    GLOSA_PORT=8787
WORKDIR /app
COPY --from=build /app/dist/server.js ./server.js
RUN mkdir -p /data && chown node:node /data
USER node
VOLUME /data
EXPOSE 8787
HEALTHCHECK --interval=30s --timeout=5s --start-period=10s \
  CMD node -e "fetch('http://127.0.0.1:'+(process.env.GLOSA_PORT||8787)+'/api/health').then(r=>process.exit(r.ok?0:1)).catch(()=>process.exit(1))"
CMD ["node", "server.js"]

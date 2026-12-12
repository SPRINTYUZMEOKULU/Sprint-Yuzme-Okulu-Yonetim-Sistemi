FROM node:22-bookworm-slim AS build
WORKDIR /app
ENV NEXT_TELEMETRY_DISABLED=1
COPY package.json package-lock.json ./
RUN npm ci --no-audit --no-fund --ignore-scripts
COPY app ./app
COPY lib ./lib
COPY public ./public
COPY types ./types
COPY middleware.ts next-env.d.ts next.config.ts tsconfig.json ./
# This isolated rehearsal image must never receive customer credentials.
ENV NEXT_PUBLIC_SUPABASE_URL=https://sprintos.invalid NEXT_PUBLIC_SUPABASE_ANON_KEY=local-test-only
RUN npm run build && npm prune --omit=dev --ignore-scripts --no-audit --no-fund

FROM node:22-bookworm-slim
WORKDIR /app
ENV NODE_ENV=production NEXT_TELEMETRY_DISABLED=1 NEXT_PUBLIC_SUPABASE_URL=https://sprintos.invalid NEXT_PUBLIC_SUPABASE_ANON_KEY=local-test-only
COPY --from=build /app/package.json ./
COPY --from=build /app/node_modules ./node_modules
COPY --from=build /app/public ./public
COPY --from=build --chown=node:node /app/.next ./.next
USER node
HEALTHCHECK --interval=20s --timeout=5s --retries=3 CMD ["node","-e","fetch('http://127.0.0.1:3000/login',{redirect:'manual'}).then(r=>process.exit(r.status===200?0:1)).catch(()=>process.exit(1))"]
CMD ["node","node_modules/next/dist/bin/next","start","-H","127.0.0.1","-p","3000"]

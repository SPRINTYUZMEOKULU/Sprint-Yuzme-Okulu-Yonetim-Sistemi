FROM node:22-bookworm-slim AS build
ENV NEXT_TELEMETRY_DISABLED=1
WORKDIR /app
COPY package*.json ./
RUN npm ci --no-audit --no-fund
COPY . .
ARG NEXT_PUBLIC_SITE_URL
ARG NEXT_PUBLIC_SUPABASE_URL
ARG NEXT_PUBLIC_SUPABASE_ANON_KEY
ARG NEXT_PUBLIC_SUPABASE_PUBLISHABLE_KEY
ARG NEXT_PUBLIC_VAPID_PUBLIC_KEY
RUN npm run typecheck && node --test tests/date-display.test.cjs tests/payment-screen-consistency.test.cjs tests/period-payment.test.cjs tests/receivable-reconciliation.test.cjs tests/payment-filter-return.test.cjs tests/reports.test.cjs
ARG SPRINT_REVISION
RUN NODE_OPTIONS=--max-old-space-size=3072 npm run build && printf "%s" "$SPRINT_REVISION" > .next/static/sprintos-version.txt && npm prune --omit=dev --ignore-scripts --no-audit --no-fund && rm -rf .next/cache
FROM node:22-bookworm-slim
WORKDIR /app
ENV NODE_ENV=production NEXT_TELEMETRY_DISABLED=1
COPY --from=build /app/node_modules ./node_modules
COPY --from=build /app/public ./public
COPY --from=build --chown=node:node /app/.next ./.next
COPY --from=build /app/package.json ./
RUN printf 'module.exports={experimental:{serverActions:{bodySizeLimit:"4mb"}},serverExternalPackages:["pdfmake","unpdf"]};' > next.config.js
USER node
CMD ["node","node_modules/next/dist/bin/next","start","-H","0.0.0.0","-p","3000"]

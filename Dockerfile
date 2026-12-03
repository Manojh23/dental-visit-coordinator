FROM node:22-slim AS build
WORKDIR /app
COPY package*.json ./
RUN npm ci
COPY . .
RUN npm run build
FROM node:22-slim
WORKDIR /app
ENV NODE_ENV=production HOST=0.0.0.0 PORT=3000
COPY --from=build /app/.output .output
COPY supabase supabase
RUN mkdir .data && chown node .data
USER node
EXPOSE 3000
CMD ["node",".output/server/index.mjs"]

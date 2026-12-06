FROM node:20-slim

# OpenSSL is required by Prisma Client on Debian slim images
RUN apt-get update && apt-get install -y --no-install-recommends openssl ca-certificates \
  && rm -rf /var/lib/apt/lists/*

WORKDIR /app

ENV NODE_ENV=production

COPY package*.json ./
COPY prisma ./prisma

RUN npm ci --omit=dev && npx prisma generate

COPY src ./src
COPY public ./public

EXPOSE 5000

# Apply migrations safely on boot, then start Express + Socket.IO server
CMD ["sh", "-c", "npx prisma migrate deploy && node src/server.js"]

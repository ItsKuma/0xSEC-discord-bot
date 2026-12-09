# Alternatywa dla systemd: uruchomienie bota w kontenerze.
# Budowanie:  docker build -t bot-kolo .
# Start:      docker run -d --name bot-kolo --restart unless-stopped \
#               --env-file .env -v bot-kolo-dane:/dane bot-kolo
FROM node:22-alpine

WORKDIR /app

# Najpierw zależności - warstwa z nimi nie przebudowuje się przy każdej zmianie kodu
COPY package.json package-lock.json ./
RUN npm ci --omit=dev

COPY tsconfig.json ./
COPY src ./src
COPY assets ./assets

# Baza w woluminie, żeby przetrwała aktualizację obrazu
ENV DATABASE_PATH=/dane/bot.sqlite
RUN mkdir -p /dane && chown node:node /dane
VOLUME /dane

USER node
# Restartami zajmuje się Docker (--restart unless-stopped).
CMD ["npx", "tsx", "src/index.ts"]

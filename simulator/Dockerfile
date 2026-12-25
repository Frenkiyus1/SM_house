FROM node:20-alpine
WORKDIR /app
COPY package.json package-lock.json* ./
RUN npm install --omit=dev
COPY shared ./shared
COPY simulator ./simulator
EXPOSE 3001
CMD ["node", "simulator/index.js"]

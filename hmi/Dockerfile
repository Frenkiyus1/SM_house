FROM node:20-alpine
WORKDIR /app
COPY package.json package-lock.json* ./
RUN npm install --omit=dev
COPY shared ./shared
COPY hmi ./hmi
EXPOSE 3000
CMD ["node", "hmi/server.js"]

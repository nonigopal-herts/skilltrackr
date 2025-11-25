# Backend Dockerfile
FROM node:20-alpine

WORKDIR /app

COPY package.json package-lock.json* ./
RUN npm install

COPY tsconfig.json ./
COPY src ./src
COPY seeds ./seeds

EXPOSE 4000
CMD ["npm", "run", "start"]

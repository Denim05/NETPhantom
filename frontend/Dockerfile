# Strictly for local Docker Compose development.
# Embarko deploys frontend/ as a managed static Vite SPA WITHOUT a Dockerfile.
FROM node:22-alpine AS dev

WORKDIR /app

RUN addgroup -S netphantom && adduser -S netphantom -G netphantom

COPY package.json package-lock.json* ./
RUN npm install

COPY . .
RUN chown -R netphantom:netphantom /app
USER netphantom

EXPOSE 5173

CMD ["npm", "run", "dev"]

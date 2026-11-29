FROM node:22-bookworm-slim

WORKDIR /workspace/web
COPY package*.json ./
RUN npm install

EXPOSE 3000
CMD ["npm", "run", "dev", "--", "--hostname", "0.0.0.0"]

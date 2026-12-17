FROM node:22-bookworm-slim
WORKDIR /app
ENV NODE_ENV=production HOST=0.0.0.0 PORT=8080
COPY package.json package-lock.json ./
RUN npm ci --omit=dev && npm cache clean --force
COPY scripts ./scripts
RUN node scripts/third-party-notices.cjs
COPY server ./server
COPY src ./src
COPY docs/images ./docs/images
COPY docs/fonts ./docs/fonts
COPY index.html landing.html privacy.html use.html favicon.svg ./
# Every stylesheet (policy.css, tutorial.css, ...), so a new one cannot be left out of the image.
COPY *.css ./
USER node
EXPOSE 8080
CMD ["npm", "start"]

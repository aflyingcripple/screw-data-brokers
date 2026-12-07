FROM mcr.microsoft.com/playwright:v1.56.1-noble
WORKDIR /app
COPY package.json ./
COPY package-lock.json ./
RUN npm ci --omit=dev
COPY runner.js server.js personas.json settings.json ./
RUN mkdir -p /data /config && cp settings.json /config/settings.json && chown -R pwuser:pwuser /data /config
USER pwuser
HEALTHCHECK --interval=30s --timeout=3s --start-period=10s CMD node -e "fetch('http://127.0.0.1:6969/').then(r=>process.exit(r.ok?0:1)).catch(()=>process.exit(1))"
CMD ["node", "runner.js"]

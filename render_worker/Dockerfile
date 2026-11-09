FROM mcr.microsoft.com/playwright:v1.64.1-noble
WORKDIR /opt/rankra-render
ENV PLAYWRIGHT_SKIP_BROWSER_DOWNLOAD=1 HOME=/tmp XDG_CACHE_HOME=/tmp/.cache XDG_CONFIG_HOME=/tmp/.config
COPY package.json ./
RUN npm install --omit=dev --ignore-scripts && npm cache clean --force
COPY worker.mjs ./
USER pwuser
ENTRYPOINT ["node", "/opt/rankra-render/worker.mjs"]

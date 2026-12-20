FROM node:22-bookworm-slim

RUN for i in 1 2 3 4 5; do \
      apt-get -o Acquire::Retries=5 -o Acquire::http::Timeout=60 update && \
      DEBIAN_FRONTEND=noninteractive apt-get -o Acquire::Retries=5 -o Acquire::http::Timeout=60 install -y --no-install-recommends bash git curl ca-certificates python3 python3-venv python3-pip ripgrep jq file unzip zip procps && break; \
      echo "apt attempt $i failed, retrying"; rm -rf /var/lib/apt/lists/*; sleep 5; \
    done && rm -rf /var/lib/apt/lists/*
RUN npm install -g pnpm@10.33.0 tsx@4.23.16
RUN mkdir -p /data && chown node:node /data && ln -s /data /workspace
USER node
ENV HOME=/home/node
WORKDIR /data
CMD ["sleep", "infinity"]

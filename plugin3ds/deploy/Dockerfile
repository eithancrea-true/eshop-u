# eShop-U's 3DS server in a container (Railway and others that pass raw TCP). See start.sh for its settings.
FROM python:3.12-slim
RUN apt-get update -q && apt-get install -y -q --no-install-recommends openssl fonts-dejavu-core fonts-dejavu-extra && rm -rf /var/lib/apt/lists/* && pip install --no-cache-dir "pillow>=11,<13"
WORKDIR /app
COPY plugin3ds plugin3ds
COPY server server
COPY store store
COPY start.sh duckdns.py ./
CMD ["bash", "start.sh"]

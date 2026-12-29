# syntax=docker/dockerfile:1
FROM python:3.12-slim-bookworm
WORKDIR /opt/piper
RUN apt-get update && apt-get install -y --no-install-recommends libgomp1 libstdc++6 \
    && rm -rf /var/lib/apt/lists/*
COPY requirements.lock ./
RUN pip install --no-cache-dir --require-hashes --only-binary=:all: -r requirements.lock

# SIWIS (fr_FR), see docs/deployment-dokploy.md for attribution and model card.
ADD --checksum=sha256:b1d946fd68d0347155fa59bce0a018924abbef3c1561181db45ca463d83963ef --chmod=0444 https://huggingface.co/rhasspy/piper-voices/resolve/b35e8d70c72a6e090b48d2886a80bce91d8a9593/fr/fr_FR/siwis/medium/fr_FR-siwis-medium.onnx ./siwis.onnx
ADD --checksum=sha256:3b3efdbcdcae930c40d8255527170ec5c87bf05e510b67f53d75fd028df40f43 --chmod=0444 https://huggingface.co/rhasspy/piper-voices/resolve/b35e8d70c72a6e090b48d2886a80bce91d8a9593/fr/fr_FR/siwis/medium/fr_FR-siwis-medium.onnx.json ./siwis.onnx.json
COPY speech.py ./
USER 10001:10001
HEALTHCHECK --interval=30s --timeout=5s --retries=5 CMD ["python", "-B", "-c", "import http.client; c=http.client.HTTPConnection('127.0.0.1',8000,timeout=4); c.request('GET','/v1/models'); assert c.getresponse().status==200"]
CMD ["python", "-B", "speech.py"]

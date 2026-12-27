FROM debian:bookworm-slim

RUN apt-get update && apt-get install -y --no-install-recommends \
      ca-certificates curl xz-utils ffmpeg python3 python3-jsonschema \
      libgl1 libx11-6 libxext6 libxi6 libxrender1 libxfixes3 libxkbcommon0 libsm6 libice6 libvulkan1 \
    && rm -rf /var/lib/apt/lists/*
RUN curl -fsSL --retry 2 --max-time 240 https://download.blender.org/release/Blender4.5/blender-4.5.18-linux-x64.tar.xz -o /tmp/blender.tar.xz \
    && echo '1109ac2261edee8d1074283ddefc6f150a7590e1d6c73ac00144ce64cc81ffad  /tmp/blender.tar.xz' | sha256sum --strict -c - \
    && mkdir -p /opt/blender \
    && tar -xJf /tmp/blender.tar.xz --strip-components=1 -C /opt/blender \
    && rm /tmp/blender.tar.xz \
    && ln -s /opt/blender/blender /usr/local/bin/blender \
    && blender --background --factory-startup --version \
    && ffmpeg -hide_banner -encoders 2>/dev/null | grep -w libx264
RUN useradd --system --uid 10001 --no-create-home blender \
    && install -d -o 10001 -g 10001 -m 0700 /data/astra-scene-queue \
    && touch /data/astra-scene-queue/.volume-init
COPY worker.py render.py scene.schema.json /opt/astra-scene/
ENV HOME=/tmp
USER 10001:10001
CMD ["python3", "/opt/astra-scene/worker.py"]

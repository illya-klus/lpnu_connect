FROM python:3.11-slim

ENV PYTHONDONTWRITEBYTECODE=1 \
    PYTHONUNBUFFERED=1 \
    PIP_NO_CACHE_DIR=1

RUN apt-get update \
    && apt-get install -y --no-install-recommends curl ca-certificates \
    && rm -rf /var/lib/apt/lists/*

WORKDIR /app

# Install Python deps first so app code changes don't bust the wheel cache.
COPY requirements.txt .
RUN pip install --upgrade pip \
    && pip install -r requirements.txt

COPY . .

# Run as a non-root user — never as root in production containers.
RUN useradd --create-home --uid 1001 appuser \
    && chown -R appuser:appuser /app \
    && chmod +x /app/scripts/docker-entrypoint.sh
USER appuser

EXPOSE 8000

# Liveness probe used by Docker / orchestrator.
HEALTHCHECK --interval=15s --timeout=5s --start-period=20s --retries=3 \
    CMD curl -fsS http://127.0.0.1:8000/health/live || exit 1

ENTRYPOINT ["/app/scripts/docker-entrypoint.sh"]
# Single worker for t3.micro (1 vCPU / 1 GB RAM). Bump to 2 on bigger boxes.
# `--no-access-log` because we emit our own structured logs.
CMD ["uvicorn", "app.main:app", "--host", "0.0.0.0", "--port", "8000", "--workers", "1", "--no-access-log"]

#!/bin/sh
set -e

python - <<'PY'
import os
import socket
import time
from urllib.parse import urlparse

database_url = os.environ.get("DATABASE_URL", "")
parsed = urlparse(database_url)
host = parsed.hostname or "postgres"
port = parsed.port or 5432
deadline = time.monotonic() + 60

while True:
    try:
        with socket.create_connection((host, port), timeout=2):
            break
    except OSError:
        if time.monotonic() >= deadline:
            raise TimeoutError(f"Timed out waiting for database at {host}:{port}")
        time.sleep(1)
PY

alembic upgrade head

exec "$@"

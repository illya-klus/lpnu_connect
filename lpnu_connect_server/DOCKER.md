# Docker Compose Setup

Start the API and Postgres:

```sh
docker compose up --build -d
```

The API is exposed at:

```sh
http://localhost:8000/docs
```

Postgres is exposed to the host on port `5433`. Inside Docker, the API uses the
Compose service name `postgres` and port `5432`.

The API container waits for Postgres, runs:

```sh
alembic upgrade head
```

and then starts:

```sh
uvicorn app.main:app --host 0.0.0.0 --port 8000
```

Useful commands:

```sh
docker compose logs -f api
docker compose down
```

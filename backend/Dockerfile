# Production image for the API (06 §1, ECR "backend"). The same image runs the ECS service
# (uvicorn) and the one-off tasks FN-01..FN-03 (alembic / app.oneoff) with a different command.
# Build: docker build --platform linux/amd64 -t backend backend/   (06 §5 step 1: x86_64)
# https://docs.astral.sh/uv/guides/integration/docker/

FROM python:3.15.2-slim AS build
COPY --from=ghcr.io/astral-sh/uv:0.13.6 /uv /bin/uv
ENV UV_COMPILE_BYTECODE=1 \
    UV_LINK_MODE=copy \
    UV_PYTHON_DOWNLOADS=never \
    UV_PROJECT_ENVIRONMENT=/opt/venv
WORKDIR /app
COPY pyproject.toml uv.lock .python-version ./
RUN uv sync --locked --no-dev --no-install-project

FROM python:3.15.2-slim
ENV PATH="/opt/venv/bin:$PATH" \
    PYTHONDONTWRITEBYTECODE=1 \
    PYTHONUNBUFFERED=1
WORKDIR /app
COPY --from=build /opt/venv /opt/venv
COPY alembic.ini ./
COPY alembic ./alembic
COPY app ./app
USER nobody

# Listens only inside the task: nginx in the same task reaches it over localhost, and port 8000
# is not exposed (06 §1). On SIGTERM uvicorn stops accepting and finishes in-flight requests.
CMD ["uvicorn", "app.main:app", "--host", "127.0.0.1", "--port", "8000"]

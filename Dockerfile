# The frontend builds into static files, so it builds on the platform of the builder and once for all platforms.
FROM --platform=$BUILDPLATFORM node:26-slim AS frontend
WORKDIR /frontend
COPY frontend/package.json frontend/pnpm-lock.yaml ./
# Node no longer ships corepack, so pnpm of the version from packageManager is installed with npm. hadolint does not
# see the version in the substitution.
# hadolint ignore=DL3016
RUN npm install --global "$(node --print "require('./package.json').packageManager")" \
    && pnpm install --frozen-lockfile
COPY frontend/ ./
RUN pnpm run build

FROM python:3.14-slim AS python

FROM python AS backend
COPY --from=ghcr.io/astral-sh/uv:0.13 /uv /bin/uv
# The environment uses the Python of the image and is copied into the final image, so it holds copies, not links,
# and compiled bytecode.
ENV UV_PYTHON_DOWNLOADS=0 UV_LINK_MODE=copy UV_COMPILE_BYTECODE=1
WORKDIR /app
COPY backend/pyproject.toml backend/uv.lock backend/.python-version ./
# The dependencies change less often than the code, so they get their own layer.
RUN --mount=type=cache,target=/root/.cache/uv uv sync --locked --no-default-groups --no-install-project
COPY backend/src ./src
RUN --mount=type=cache,target=/root/.cache/uv uv sync --locked --no-default-groups --no-editable

FROM python
COPY --from=backend /app/.venv /app/.venv
COPY --from=frontend /frontend/dist /app/static
ENV PATH="/app/.venv/bin:$PATH" \
    PYTHONUNBUFFERED=1 \
    FIDEM_DASHBOARD_STATIC_DIR=/app/static
# A numeric user, so that Kubernetes can check runAsNonRoot.
USER 10001
EXPOSE 8000
# The slim image has no curl, and the port comes from the settings of the server. In the start period the probe runs
# every second, so the container is soon healthy.
HEALTHCHECK --interval=30s --timeout=3s --start-period=10s --start-interval=1s \
    CMD ["python", "-c", "from os import environ; from urllib.request import urlopen; from fidem_dashboard.settings import Settings; urlopen(f'http://127.0.0.1:{Settings.from_env(environ).port}/health', timeout=2)"]
CMD ["python", "-m", "fidem_dashboard"]

FROM node:20-slim AS frontend-build

WORKDIR /app/frontend

COPY frontend/package.json frontend/package-lock.json /app/frontend/
RUN npm ci

COPY frontend /app/frontend
RUN npm run build

FROM python:3.12-slim

ENV PYTHONDONTWRITEBYTECODE=1 \
    PYTHONUNBUFFERED=1 \
    PM_STATIC_DIR=/app/frontend/out

WORKDIR /app/backend

RUN pip install --no-cache-dir uv

COPY backend/requirements.txt /app/backend/requirements.txt
RUN uv pip install --system -r /app/backend/requirements.txt

COPY backend /app/backend
COPY --from=frontend-build /app/frontend/out /app/frontend/out

RUN useradd --create-home appuser

EXPOSE 8000

HEALTHCHECK --interval=30s --timeout=5s --start-period=10s \
  CMD ["python", "-c", "import urllib.request; urllib.request.urlopen('http://127.0.0.1:8000/health')"]

# Start as root only to take ownership of the data, as older volumes belong to root.
CMD ["sh", "-c", "mkdir -p data && chown -R appuser:appuser data && exec setpriv --reuid=appuser --regid=appuser --init-groups uvicorn app.main:app --host 0.0.0.0 --port 8000"]

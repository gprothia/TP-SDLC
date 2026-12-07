FROM python:3.12-slim
# Patch fixed OS vulnerabilities (SEC-3) and run as an unprivileged user (SEC-4).
RUN apt-get update && apt-get install -y --no-install-recommends libzstd1 \
    && rm -rf /var/lib/apt/lists/* \
    && useradd --system --uid 10001 --no-create-home app
WORKDIR /app
COPY requirements.txt .
RUN pip install --no-cache-dir -r requirements.txt
COPY *.py ./
COPY migrations/ ./migrations/
USER 10001
EXPOSE 8080
CMD ["uvicorn", "app:app", "--host", "0.0.0.0", "--port", "8080"]

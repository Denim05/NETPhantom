# Strictly for local/portable Docker Compose development.
# Embarko deployment DOES NOT use Dockerfiles; exclude this file when packaging for Embarko.
FROM python:3.13-slim AS base

ENV PYTHONDONTWRITEBYTECODE=1 \
    PYTHONUNBUFFERED=1 \
    PIP_NO_CACHE_DIR=1

WORKDIR /app

RUN addgroup --system netphantom && adduser --system --ingroup netphantom netphantom

COPY requirements.txt .
RUN pip install --upgrade pip && pip install -r requirements.txt

COPY main.py embarko.json pyproject.toml ./
COPY app ./app

RUN chown -R netphantom:netphantom /app
USER netphantom

EXPOSE 8000

CMD ["python", "main.py"]

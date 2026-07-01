FROM python:3.11-slim

WORKDIR /app

# Install deps (without heavy faster-whisper)
COPY backend/requirements-cloud.txt .
RUN pip install --no-cache-dir -r requirements-cloud.txt

# Copy code
COPY backend/ ./backend/
COPY frontend/renderer/ ./frontend/renderer/

WORKDIR /app/backend
EXPOSE 8000

CMD ["python", "-m", "uvicorn", "main:app", "--host", "0.0.0.0", "--port", "8000"]

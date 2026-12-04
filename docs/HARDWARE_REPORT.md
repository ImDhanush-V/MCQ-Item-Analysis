# Hardware & Environment Diagnostic Report

Generated: 2026-12-02 05:18:37 UTC

## Host System
- **OS**: Windows 11 (AMD64)
- **CPU**: Intel64 Family 6 Model 197 Stepping 2, GenuineIntel
- **Logical CPU Cores**: 16
- **System RAM**: 31.43 GB total (18.56 GB free)
- **Disk Space (C:)**: 754.3 GB free / 951.6 GB total

## GPU & Self-Hosted MedGemma 27B Readiness
- **NVIDIA GPU / `nvidia-smi`**: Unavailable (FileNotFoundError)
- **MedGemma 27B (`google/medgemma-27b-text-it`) Feasibility**: NOT READY for local 27B inference (no NVIDIA GPU detected on this machine). Use remote vLLM endpoint, API provider, or DEMO MODE locally.

## Installed Toolchain
- **Python**: 3.14.4
- **Node.js**: v24.15.0
- **Docker**: Unavailable (FileNotFoundError)
- **PostgreSQL (`psql`)**: Unavailable (FileNotFoundError)
- **Tesseract OCR**: Not installed

## Recommended Local Mode for This Machine
Run FastAPI with local SQLite (`DATABASE_URL=sqlite:///./data/medqgen.db`) and pure-Python hybrid TF-IDF/embedding RAG on Windows; deploy `docker-compose.yml` with PostgreSQL + pgvector + vLLM on your Linux GPU server.

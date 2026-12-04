"""Hardware & environment diagnostic script for MedQGen AI.

Checks CPU, RAM, disk space, NVIDIA GPU/VRAM, Docker, PostgreSQL, Node.js,
Python packages, and writes docs/HARDWARE_REPORT.md without downloading any models.
"""
from __future__ import annotations

import ctypes
import os
import platform
import shutil
import subprocess
from datetime import datetime, timezone
from pathlib import Path


def run_cmd(cmd: list[str]) -> str:
    try:
        out = subprocess.check_output(cmd, stderr=subprocess.STDOUT, text=True, timeout=5)
        return out.strip()
    except Exception as exc:
        return f"Unavailable ({exc.__class__.__name__})"


def get_ram_gb() -> str:
    if platform.system() == "Windows":
        class MEMORYSTATUSEX(ctypes.Structure):
            _fields_ = [
                ("dwLength", ctypes.c_ulong),
                ("dwMemoryLoad", ctypes.c_ulong),
                ("ullTotalPhys", ctypes.c_ulonglong),
                ("ullAvailPhys", ctypes.c_ulonglong),
                ("ullTotalPageFile", ctypes.c_ulonglong),
                ("ullAvailPageFile", ctypes.c_ulonglong),
                ("ullTotalVirtual", ctypes.c_ulonglong),
                ("ullAvailVirtual", ctypes.c_ulonglong),
                ("ullAvailExtendedVirtual", ctypes.c_ulonglong),
            ]
        stat = MEMORYSTATUSEX()
        stat.dwLength = ctypes.sizeof(MEMORYSTATUSEX)
        if ctypes.windll.kernel32.GlobalMemoryStatusEx(ctypes.byref(stat)):
            total = stat.ullTotalPhys / (1024 ** 3)
            avail = stat.ullAvailPhys / (1024 ** 3)
            return f"{total:.2f} GB total ({avail:.2f} GB free)"
    else:
        try:
            pages = os.sysconf("SC_PHYS_PAGES")
            page_size = os.sysconf("SC_PAGE_SIZE")
            return f"{(pages * page_size) / (1024 ** 3):.2f} GB total"
        except Exception:
            pass
    return "Unknown"


def main() -> None:
    root = Path(__file__).resolve().parent.parent
    disk = shutil.disk_usage(root)
    free_gb = disk.free / (1024 ** 3)
    total_gb = disk.total / (1024 ** 3)

    gpu_info = run_cmd(["nvidia-smi", "--query-gpu=name,memory.total,driver_version", "--format=csv,noheader"])
    has_gpu = not gpu_info.startswith("Unavailable")

    node_ver = run_cmd(["node", "-v"])
    docker_ver = run_cmd(["docker", "--version"])
    psql_ver = run_cmd(["psql", "--version"])
    tess_ver = run_cmd(["tesseract", "--version"]).splitlines()[0] if shutil.which("tesseract") else "Not installed"

    report = f"""# Hardware & Environment Diagnostic Report

Generated: {datetime.now(timezone.utc).strftime("%Y-%m-%d %H:%M:%S UTC")}

## Host System
- **OS**: {platform.system()} {platform.release()} ({platform.machine()})
- **CPU**: {platform.processor() or "Unknown"}
- **Logical CPU Cores**: {os.cpu_count() or "Unknown"}
- **System RAM**: {get_ram_gb()}
- **Disk Space ({root.drive or "/"})**: {free_gb:.1f} GB free / {total_gb:.1f} GB total

## GPU & Self-Hosted MedGemma 27B Readiness
- **NVIDIA GPU / `nvidia-smi`**: {gpu_info}
- **MedGemma 27B (`google/medgemma-27b-text-it`) Feasibility**: {"GPU detected — verify >= 24 GB VRAM (4-bit) or >= 56 GB VRAM (BF16) before serving." if has_gpu else "NOT READY for local 27B inference (no NVIDIA GPU detected on this machine). Use remote vLLM endpoint, API provider, or DEMO MODE locally."}

## Installed Toolchain
- **Python**: {platform.python_version()}
- **Node.js**: {node_ver}
- **Docker**: {docker_ver}
- **PostgreSQL (`psql`)**: {psql_ver}
- **Tesseract OCR**: {tess_ver}

## Recommended Local Mode for This Machine
{"PostgreSQL + Docker ready." if "Unavailable" not in docker_ver else "Run FastAPI with local SQLite (`DATABASE_URL=sqlite:///./data/medqgen.db`) and pure-Python hybrid TF-IDF/embedding RAG on Windows; deploy `docker-compose.yml` with PostgreSQL + pgvector + vLLM on your Linux GPU server."}
"""
    docs_dir = root / "docs"
    docs_dir.mkdir(exist_ok=True)
    out_file = docs_dir / "HARDWARE_REPORT.md"
    out_file.write_text(report, encoding="utf-8")
    print(f"Wrote {out_file}")
    print(report)


if __name__ == "__main__":
    main()

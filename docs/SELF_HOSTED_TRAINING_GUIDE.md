# Running MedGemma Locally or Self-Training Without Paid API Keys

You can run this entire platform **without any paid cloud API key** by serving your own open-weight or fine-tuned medical model (such as `google/medgemma-27b-text-it` or smaller quantized variants like `medgemma-4b-it`) on a Linux GPU machine.

## Option A — Use Pre-Trained MedGemma via vLLM (No Training Needed First)
Because **all textbooks and rules are injected via RAG (`docs/`)**, you do **not** need to train MedGemma on PDFs first.

1. Run hardware check:
   ```bash
   python scripts/hardware_check.py
   ```
   *(MedGemma 27B typically needs an NVIDIA GPU with >= 24 GB VRAM in 4-bit quantization or >= 56 GB VRAM in BF16; your Windows laptop currently has no NVIDIA GPU, so run vLLM on a GPU workstation/cloud VM.)*

2. Accept the license on Hugging Face (`google/medgemma-27b-text-it`) and export `HF_TOKEN` on your GPU server, then start vLLM:
   ```bash
   vllm serve google/medgemma-27b-text-it --port 8000
   ```

3. Point `.env` to your server:
   ```env
   MODEL_PROVIDER=openai_compatible
   MODEL_BASE_URL=http://<YOUR_GPU_SERVER_IP>:8000/v1
   MODEL_ID=google/medgemma-27b-text-it
   ```
   When active, `server/ai-core.ts` automatically uses your MedGemma server as the primary drafter in the multi-model council!

## Option B — Fine-Tune Your Own Community Medicine LoRA Adapter (QLoRA)
Once faculty approve high-quality Coupled MCQs in the platform:

1. **Export faculty-approved examples** (automatically excludes benchmark gold sets to avoid data leakage):
   ```bash
   python training/scripts/prepare_dataset.py
   ```
   Output: `training/datasets/community_medicine_approved.jsonl`.

2. **Preview training configuration (Dry Run)**:
   ```bash
   python training/scripts/train_lora.py
   ```

3. **Train on your Linux GPU machine**:
   ```bash
   python training/scripts/train_lora.py --confirm-train --base-model google/medgemma-27b-text-it
   ```

4. **Serve your fine-tuned adapter in vLLM** (exact same OpenAI-compatible interface):
   ```bash
   vllm serve google/medgemma-27b-text-it --enable-lora --lora-modules cm-expert=training/adapters/cm-medgemma-lora-v1 --port 8000
   ```
   Then set `MODEL_ID=cm-expert` in `.env`.

## Multi-Model Council Debate (`server/ai-core.ts`)
You can combine multiple models simultaneously so they argue against each other before returning one finalized MCQ:
- **Drafter**: `MODEL_BASE_URL` / `MODEL_ID` (your self-trained MedGemma) or `MCQ_AI_API_KEY` (Gemini)
- **Adversarial Challenger**: `COUNCIL_BASE_URL` / `COUNCIL_MODEL_ID` (optional 3rd model) or a different Gemini Flash model challenging against `docs/Coupled_MCQ_AI_Quality_Checklist_Community_Medicine.docx`
- **Arbiter + Deterministic Audit (`server/quality-audit.ts`)**: resolves defects across up to 4 loops and returns one clean finalized Coupled MCQ.

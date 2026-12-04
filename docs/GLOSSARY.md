# MedQGen AI Glossary

- **CBME (Competency-Based Medical Education)**: Indian MBBS curriculum standard governed by the NMC Revised Curriculum 2024. Community Medicine includes 20 topics and 136 competencies.
- **NMC Learning Levels (`Knows`, `Knows How`, `Shows How`, `Performs`)**: Official curriculum progression kept separate from MCQ cognitive classifications (`Recall`, `Understanding`, `Application`, `Analysis`, `Data interpretation`).
- **RAG (Retrieval-Augmented Generation)**: Searching indexed central textbooks/guidelines for relevant passages and supplying them in the model prompt with page citations.
- **Embeddings & pgvector**: Numeric vectors representing text meaning for semantic search in PostgreSQL (`pgvector`), paired locally on Windows with pure-Python hybrid TF-IDF/keyword retrieval.
- **Quality Policy (`DRAFT` vs `ACTIVE`)**: Administrator-managed rubric of 10 evaluation criteria (`HARD_FAIL` vs `SOFT_FAIL`).
- **LoRA / QLoRA**: Parameter-efficient fine-tuning adapters trained later ONLY on faculty-approved, non-demo, non-benchmark Community Medicine questions (`training/scripts/prepare_dataset.py`).
- **Difficulty Index ($P$), Discrimination ($DI$), NFD**: Psychometric metrics in the standalone **Item Analysis** sub-module. $P$ uses non-blank respondents as its denominator per question.

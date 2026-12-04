-- Enable pgvector extension for PostgreSQL server deployments
CREATE EXTENSION IF NOT EXISTS vector;

-- Vector index helper for document chunk semantic search when pgvector column is populated
-- ALTER TABLE document_chunks ADD COLUMN IF NOT EXISTS embedding vector(1024);
-- CREATE INDEX IF NOT EXISTS idx_chunks_embedding ON document_chunks USING ivfflat (embedding vector_cosine_ops) WITH (lists = 100);

from __future__ import annotations

from datetime import datetime, timezone
from typing import Any

from sqlalchemy import (
    Boolean,
    DateTime,
    Float,
    ForeignKey,
    Index,
    Integer,
    JSON,
    String,
    Text,
    UniqueConstraint,
)
from sqlalchemy.orm import Mapped, mapped_column, relationship

from app.database.base import Base


def utcnow() -> datetime:
    return datetime.now(timezone.utc)


class Organization(Base):
    __tablename__ = "organizations"
    id: Mapped[int] = mapped_column(Integer, primary_key=True)
    name: Mapped[str] = mapped_column(String(200), unique=True, nullable=False)
    code: Mapped[str] = mapped_column(String(40), unique=True, nullable=False)
    created_at: Mapped[datetime] = mapped_column(DateTime(timezone=True), default=utcnow)


class User(Base):
    __tablename__ = "users"
    id: Mapped[int] = mapped_column(Integer, primary_key=True)
    organization_id: Mapped[int | None] = mapped_column(ForeignKey("organizations.id"))
    email: Mapped[str] = mapped_column(String(200), unique=True, index=True, nullable=False)
    full_name: Mapped[str] = mapped_column(String(200), nullable=False)
    role: Mapped[str] = mapped_column(String(40), default="faculty", nullable=False)  # admin | faculty
    password_hash: Mapped[str] = mapped_column(String(256), nullable=False)
    is_active: Mapped[bool] = mapped_column(Boolean, default=True)
    created_at: Mapped[datetime] = mapped_column(DateTime(timezone=True), default=utcnow)


class Subject(Base):
    __tablename__ = "subjects"
    id: Mapped[int] = mapped_column(Integer, primary_key=True)
    code: Mapped[str] = mapped_column(String(30), unique=True, nullable=False)
    name: Mapped[str] = mapped_column(String(120), unique=True, nullable=False)
    curriculum_standard: Mapped[str] = mapped_column(String(240), default="NMC Revised CBME Curriculum 2024")
    is_active: Mapped[bool] = mapped_column(Boolean, default=False)
    created_at: Mapped[datetime] = mapped_column(DateTime(timezone=True), default=utcnow)


class TopicCategory(Base):
    __tablename__ = "topic_categories"
    __table_args__ = (UniqueConstraint("subject_id", "code", name="uq_subject_topic_code"),)

    id: Mapped[int] = mapped_column(Integer, primary_key=True)
    subject_id: Mapped[int] = mapped_column(ForeignKey("subjects.id"), nullable=False, index=True)
    code: Mapped[str] = mapped_column(String(30), nullable=False)
    name: Mapped[str] = mapped_column(String(200), nullable=False)
    display_order: Mapped[int] = mapped_column(Integer, default=1)


class Textbook(Base):
    __tablename__ = "textbooks"
    id: Mapped[int] = mapped_column(Integer, primary_key=True)
    subject_id: Mapped[int] = mapped_column(ForeignKey("subjects.id"), nullable=False, index=True)
    title: Mapped[str] = mapped_column(String(250), nullable=False)
    author: Mapped[str] = mapped_column(String(200), default="")
    issuing_authority: Mapped[str] = mapped_column(String(200), default="")
    edition: Mapped[str] = mapped_column(String(80), default="")
    publication_date: Mapped[str] = mapped_column(String(40), default="")
    effective_date: Mapped[str] = mapped_column(String(40), default="")
    last_reviewed_date: Mapped[str] = mapped_column(String(40), default="")
    publication_year: Mapped[int | None] = mapped_column(Integer)
    license_permission: Mapped[str] = mapped_column(String(200), default="Institutional Educational Use")
    created_at: Mapped[datetime] = mapped_column(DateTime(timezone=True), default=utcnow)


class Document(Base):
    __tablename__ = "documents"
    __table_args__ = (
        Index("ix_documents_subj_status_created", "subject_id", "source_status", "status", "created_at"),
    )
    id: Mapped[int] = mapped_column(Integer, primary_key=True)
    organization_id: Mapped[int | None] = mapped_column(ForeignKey("organizations.id"))
    subject_id: Mapped[int] = mapped_column(ForeignKey("subjects.id"), nullable=False, index=True)
    textbook_id: Mapped[int | None] = mapped_column(ForeignKey("textbooks.id"), index=True)
    uploaded_by: Mapped[int | None] = mapped_column(ForeignKey("users.id"))
    filename: Mapped[str] = mapped_column(String(260), nullable=False)
    storage_path: Mapped[str] = mapped_column(String(500), nullable=False)
    file_hash: Mapped[str] = mapped_column(String(64), unique=True, index=True, nullable=False)
    file_type: Mapped[str] = mapped_column(String(20), nullable=False)
    source_type: Mapped[str] = mapped_column(String(60), default="textbook")
    # textbook | nmc_curriculum | faculty_notes | indian_guideline | govt_programme | icmr | who | institutional_regulation
    topic_category: Mapped[str] = mapped_column(String(200), default="")
    source_status: Mapped[str] = mapped_column(String(40), default="ACTIVE", index=True)
    # ACTIVE | SUPERSEDED | CONFLICT_FLAGGED | ARCHIVED
    supersedes_document_id: Mapped[int | None] = mapped_column(ForeignKey("documents.id", ondelete="SET NULL"))
    conflict_note: Mapped[str] = mapped_column(Text, default="")
    page_count: Mapped[int] = mapped_column(Integer, default=0)
    ocr_required: Mapped[bool] = mapped_column(Boolean, default=False)
    status: Mapped[str] = mapped_column(String(40), default="UPLOADED", index=True)
    processing_report: Mapped[dict[str, Any]] = mapped_column(JSON, default=dict)
    processing_version: Mapped[str] = mapped_column(String(30), default="v1.0")
    created_at: Mapped[datetime] = mapped_column(DateTime(timezone=True), default=utcnow)

    chunks: Mapped[list["DocumentChunk"]] = relationship(back_populates="document", cascade="all, delete-orphan")


class DocumentChunk(Base):
    __tablename__ = "document_chunks"
    __table_args__ = (
        Index("ix_chunks_doc_page", "document_id", "page_number"),
        Index("ix_chunks_subj_topic", "subject_id", "topic"),
    )
    id: Mapped[int] = mapped_column(Integer, primary_key=True)
    document_id: Mapped[int] = mapped_column(ForeignKey("documents.id", ondelete="CASCADE"), nullable=False, index=True)
    subject_id: Mapped[int] = mapped_column(ForeignKey("subjects.id"), nullable=False, index=True)
    chunk_index: Mapped[int] = mapped_column(Integer, nullable=False)
    chapter: Mapped[str] = mapped_column(String(240), default="")
    section: Mapped[str] = mapped_column(String(240), default="")
    topic: Mapped[str] = mapped_column(String(240), default="")
    page_number: Mapped[int] = mapped_column(Integer, default=1)
    content: Mapped[str] = mapped_column(Text, nullable=False)
    token_estimate: Mapped[int] = mapped_column(Integer, default=0)
    competency_tags: Mapped[list[str]] = mapped_column(JSON, default=list)
    embedding_vector: Mapped[list[float] | None] = mapped_column(JSON)
    processing_version: Mapped[str] = mapped_column(String(30), default="v1.0")
    created_at: Mapped[datetime] = mapped_column(DateTime(timezone=True), default=utcnow)

    document: Mapped["Document"] = relationship(back_populates="chunks")


class CompetencySource(Base):
    __tablename__ = "competency_sources"
    id: Mapped[int] = mapped_column(Integer, primary_key=True)
    title: Mapped[str] = mapped_column(String(260), nullable=False)
    curriculum_version: Mapped[str] = mapped_column(String(120), nullable=False)
    source_url: Mapped[str] = mapped_column(String(500), default="")
    is_official: Mapped[bool] = mapped_column(Boolean, default=False)
    created_at: Mapped[datetime] = mapped_column(DateTime(timezone=True), default=utcnow)


class Competency(Base):
    __tablename__ = "competencies"
    __table_args__ = (
        UniqueConstraint("subject_id", "official_code", name="uq_subject_comp_code"),
        Index("ix_comp_subj_topic_active", "subject_id", "topic", "verification_status", "is_active"),
    )

    id: Mapped[int] = mapped_column(Integer, primary_key=True)
    subject_id: Mapped[int] = mapped_column(ForeignKey("subjects.id"), nullable=False, index=True)
    source_id: Mapped[int | None] = mapped_column(ForeignKey("competency_sources.id"))
    official_code: Mapped[str] = mapped_column(String(40), index=True, nullable=False)
    description: Mapped[str] = mapped_column(Text, nullable=False)
    domain: Mapped[str] = mapped_column(String(40), default="Knowledge")  # Knowledge | Skills | Attitude | Communication
    core_status: Mapped[str] = mapped_column(String(20), default="Core")  # Core | Non-Core
    organ_system: Mapped[str] = mapped_column(String(140), default="")
    topic: Mapped[str] = mapped_column(String(180), default="")
    subtopic: Mapped[str] = mapped_column(String(180), default="")
    nmc_level: Mapped[str] = mapped_column(String(40), default="Knows")  # Knows | Knows How | Shows How | Performs
    mcq_assessable: Mapped[bool] = mapped_column(Boolean, default=True)
    source_page: Mapped[str] = mapped_column(String(60), default="")
    curriculum_version: Mapped[str] = mapped_column(String(120), default="NMC CBME 2024")
    is_sample: Mapped[bool] = mapped_column(Boolean, default=True)
    verification_status: Mapped[str] = mapped_column(String(40), default="PENDING_VERIFICATION", index=True)
    verified_by: Mapped[int | None] = mapped_column(ForeignKey("users.id"))
    associated_chapters: Mapped[list[str]] = mapped_column(JSON, default=list)
    suggested_assessment: Mapped[list[str]] = mapped_column(JSON, default=lambda: ["Written MCQ"])
    is_active: Mapped[bool] = mapped_column(Boolean, default=True)
    created_at: Mapped[datetime] = mapped_column(DateTime(timezone=True), default=utcnow)


class CompetencyMapping(Base):
    __tablename__ = "competency_mappings"
    id: Mapped[int] = mapped_column(Integer, primary_key=True)
    competency_id: Mapped[int] = mapped_column(ForeignKey("competencies.id", ondelete="CASCADE"), nullable=False, index=True)
    document_id: Mapped[int] = mapped_column(ForeignKey("documents.id", ondelete="CASCADE"), nullable=False, index=True)
    chapter: Mapped[str] = mapped_column(String(240), default="")
    relevance_note: Mapped[str] = mapped_column(Text, default="")
    verified: Mapped[bool] = mapped_column(Boolean, default=False)
    created_at: Mapped[datetime] = mapped_column(DateTime(timezone=True), default=utcnow)


class AssessmentRule(Base):
    __tablename__ = "assessment_rules"
    id: Mapped[int] = mapped_column(Integer, primary_key=True)
    rule_id: Mapped[str] = mapped_column(String(40), unique=True, nullable=False)
    name: Mapped[str] = mapped_column(String(180), nullable=False)
    description: Mapped[str] = mapped_column(Text, nullable=False)
    category: Mapped[str] = mapped_column(String(80), nullable=False)
    tier: Mapped[str] = mapped_column(String(60), default="global_mandatory")
    priority: Mapped[int] = mapped_column(Integer, default=100)
    mandatory: Mapped[bool] = mapped_column(Boolean, default=True)
    validation_method: Mapped[str] = mapped_column(String(40), default="programmatic")
    applicable_subject: Mapped[str] = mapped_column(String(60), default="ALL")
    question_format: Mapped[str] = mapped_column(String(60), default="ALL")
    parameters: Mapped[dict[str, Any]] = mapped_column(JSON, default=dict)
    version: Mapped[str] = mapped_column(String(30), default="1.0.0")
    is_active: Mapped[bool] = mapped_column(Boolean, default=True)
    created_at: Mapped[datetime] = mapped_column(DateTime(timezone=True), default=utcnow)


class RuleVersion(Base):
    __tablename__ = "rule_versions"
    id: Mapped[int] = mapped_column(Integer, primary_key=True)
    version_tag: Mapped[str] = mapped_column(String(40), unique=True, nullable=False)
    snapshot: Mapped[list[dict[str, Any]]] = mapped_column(JSON, default=list)
    created_at: Mapped[datetime] = mapped_column(DateTime(timezone=True), default=utcnow)


class GenerationBlueprint(Base):
    __tablename__ = "generation_blueprints"
    id: Mapped[int] = mapped_column(Integer, primary_key=True)
    name: Mapped[str] = mapped_column(String(200), nullable=False)
    subject_id: Mapped[int] = mapped_column(ForeignKey("subjects.id"), nullable=False)
    total_questions: Mapped[int] = mapped_column(Integer, nullable=False)
    cognitive_distribution: Mapped[dict[str, int]] = mapped_column(JSON, default=dict)
    difficulty_distribution: Mapped[dict[str, int]] = mapped_column(JSON, default=dict)
    competency_weights: Mapped[dict[str, int]] = mapped_column(JSON, default=dict)
    n_options: Mapped[int] = mapped_column(Integer, default=4)
    question_type: Mapped[str] = mapped_column(String(80), default="Epidemiological application")
    created_by: Mapped[int | None] = mapped_column(ForeignKey("users.id"))
    created_at: Mapped[datetime] = mapped_column(DateTime(timezone=True), default=utcnow)


class ModelVersion(Base):
    __tablename__ = "model_versions"
    id: Mapped[int] = mapped_column(Integer, primary_key=True)
    provider: Mapped[str] = mapped_column(String(60), nullable=False)
    model_id: Mapped[str] = mapped_column(String(180), nullable=False)
    is_demo: Mapped[bool] = mapped_column(Boolean, default=False)
    created_at: Mapped[datetime] = mapped_column(DateTime(timezone=True), default=utcnow)


class GenerationJob(Base):
    __tablename__ = "generation_jobs"
    id: Mapped[int] = mapped_column(Integer, primary_key=True)
    subject_id: Mapped[int] = mapped_column(ForeignKey("subjects.id"), nullable=False)
    competency_id: Mapped[int | None] = mapped_column(ForeignKey("competencies.id"))
    blueprint_id: Mapped[int | None] = mapped_column(ForeignKey("generation_blueprints.id"))
    created_by: Mapped[int | None] = mapped_column(ForeignKey("users.id"))
    model_provider: Mapped[str] = mapped_column(String(60), nullable=False)
    model_id: Mapped[str] = mapped_column(String(180), nullable=False)
    ruleset_version: Mapped[str] = mapped_column(String(40), default="1.0.0")
    status: Mapped[str] = mapped_column(String(40), default="COMPLETED")
    request_payload: Mapped[dict[str, Any]] = mapped_column(JSON, default=dict)
    created_at: Mapped[datetime] = mapped_column(DateTime(timezone=True), default=utcnow)


class Question(Base):
    __tablename__ = "questions"
    __table_args__ = (
        Index("ix_questions_subj_status_created", "subject_id", "status", "created_at"),
        Index("ix_questions_provider_comp", "model_provider", "competency_code"),
    )
    id: Mapped[int] = mapped_column(Integer, primary_key=True)
    job_id: Mapped[int | None] = mapped_column(ForeignKey("generation_jobs.id"))
    subject_id: Mapped[int] = mapped_column(ForeignKey("subjects.id"), nullable=False, index=True)
    competency_id: Mapped[int | None] = mapped_column(ForeignKey("competencies.id"), index=True)
    competency_code: Mapped[str] = mapped_column(String(40), default="")
    topic: Mapped[str] = mapped_column(String(180), default="")
    question_stem: Mapped[str] = mapped_column(Text, nullable=False)
    correct_option_id: Mapped[str] = mapped_column(String(4), nullable=False)
    explanation: Mapped[str] = mapped_column(Text, nullable=False)
    option_rationales: Mapped[dict[str, str]] = mapped_column(JSON, default=dict)
    cognitive_level: Mapped[str] = mapped_column(String(40), default="Application")
    difficulty: Mapped[str] = mapped_column(String(40), default="Moderate")
    question_type: Mapped[str] = mapped_column(String(80), default="Epidemiological application")
    calculation_verification: Mapped[dict[str, Any] | None] = mapped_column(JSON)
    status: Mapped[str] = mapped_column(String(50), default="PENDING_FACULTY_REVIEW", index=True)
    validation_status: Mapped[str] = mapped_column(String(50), default="PASSED_AUTOMATED_CHECKS")
    ruleset_version: Mapped[str] = mapped_column(String(40), default="1.0.0")
    model_provider: Mapped[str] = mapped_column(String(60), default="mock")
    model_id: Mapped[str] = mapped_column(String(180), default="demo-mock")
    is_demo_generated: Mapped[bool] = mapped_column(Boolean, default=False)
    generated_by: Mapped[int | None] = mapped_column(ForeignKey("users.id"))
    reviewed_by: Mapped[int | None] = mapped_column(ForeignKey("users.id"))
    approved_by: Mapped[int | None] = mapped_column(ForeignKey("users.id"))
    created_at: Mapped[datetime] = mapped_column(DateTime(timezone=True), default=utcnow)
    updated_at: Mapped[datetime] = mapped_column(DateTime(timezone=True), default=utcnow, onupdate=utcnow)

    options: Mapped[list["QuestionOption"]] = relationship(back_populates="question", cascade="all, delete-orphan")
    sources: Mapped[list["QuestionSource"]] = relationship(back_populates="question", cascade="all, delete-orphan")
    validations: Mapped[list["ValidationResult"]] = relationship(back_populates="question", cascade="all, delete-orphan")
    versions: Mapped[list["QuestionVersion"]] = relationship(back_populates="question", cascade="all, delete-orphan")
    reviews: Mapped[list["FacultyReview"]] = relationship(back_populates="question", cascade="all, delete-orphan")


class QuestionOption(Base):
    __tablename__ = "question_options"
    id: Mapped[int] = mapped_column(Integer, primary_key=True)
    question_id: Mapped[int] = mapped_column(ForeignKey("questions.id", ondelete="CASCADE"), nullable=False, index=True)
    option_id: Mapped[str] = mapped_column(String(4), nullable=False)
    text: Mapped[str] = mapped_column(Text, nullable=False)
    question: Mapped["Question"] = relationship(back_populates="options")


class QuestionSource(Base):
    __tablename__ = "question_sources"
    id: Mapped[int] = mapped_column(Integer, primary_key=True)
    question_id: Mapped[int] = mapped_column(ForeignKey("questions.id", ondelete="CASCADE"), nullable=False, index=True)
    document_id: Mapped[int] = mapped_column(ForeignKey("documents.id", ondelete="CASCADE"), nullable=False)
    chunk_id: Mapped[int | None] = mapped_column(ForeignKey("document_chunks.id", ondelete="SET NULL"))
    book_title: Mapped[str] = mapped_column(String(250), default="")
    chapter: Mapped[str] = mapped_column(String(240), default="")
    page_number: Mapped[int] = mapped_column(Integer, default=1)
    excerpt: Mapped[str] = mapped_column(Text, default="")
    similarity_score: Mapped[float] = mapped_column(Float, default=0.0)
    question: Mapped["Question"] = relationship(back_populates="sources")


class QuestionVersion(Base):
    __tablename__ = "question_versions"
    id: Mapped[int] = mapped_column(Integer, primary_key=True)
    question_id: Mapped[int] = mapped_column(ForeignKey("questions.id", ondelete="CASCADE"), nullable=False, index=True)
    version_number: Mapped[int] = mapped_column(Integer, nullable=False)
    edited_by: Mapped[int | None] = mapped_column(ForeignKey("users.id"))
    change_summary: Mapped[str] = mapped_column(String(300), default="Initial AI generation")
    snapshot: Mapped[dict[str, Any]] = mapped_column(JSON, nullable=False)
    created_at: Mapped[datetime] = mapped_column(DateTime(timezone=True), default=utcnow)
    question: Mapped["Question"] = relationship(back_populates="versions")


class ValidationResult(Base):
    __tablename__ = "validation_results"
    id: Mapped[int] = mapped_column(Integer, primary_key=True)
    question_id: Mapped[int] = mapped_column(ForeignKey("questions.id", ondelete="CASCADE"), nullable=False, index=True)
    status: Mapped[str] = mapped_column(String(50), nullable=False)
    checks: Mapped[list[dict[str, Any]]] = mapped_column(JSON, default=list)
    failed_checks: Mapped[list[str]] = mapped_column(JSON, default=list)
    warnings: Mapped[list[str]] = mapped_column(JSON, default=list)
    suggested_corrections: Mapped[list[str]] = mapped_column(JSON, default=list)
    validator_version: Mapped[str] = mapped_column(String(60), default="deterministic-v1.0")
    created_at: Mapped[datetime] = mapped_column(DateTime(timezone=True), default=utcnow)
    question: Mapped["Question"] = relationship(back_populates="validations")


class FacultyReview(Base):
    __tablename__ = "faculty_reviews"
    id: Mapped[int] = mapped_column(Integer, primary_key=True)
    question_id: Mapped[int] = mapped_column(ForeignKey("questions.id", ondelete="CASCADE"), nullable=False, index=True)
    reviewer_id: Mapped[int | None] = mapped_column(ForeignKey("users.id"))
    decision: Mapped[str] = mapped_column(String(40), nullable=False)
    comments: Mapped[str] = mapped_column(Text, default="")
    created_at: Mapped[datetime] = mapped_column(DateTime(timezone=True), default=utcnow)
    question: Mapped["Question"] = relationship(back_populates="reviews")


class TrainingExample(Base):
    __tablename__ = "training_examples"
    id: Mapped[int] = mapped_column(Integer, primary_key=True)
    question_id: Mapped[int] = mapped_column(ForeignKey("questions.id", ondelete="CASCADE"), unique=True, nullable=False)
    subject_code: Mapped[str] = mapped_column(String(30), nullable=False)
    competency_code: Mapped[str] = mapped_column(String(40), default="")
    prompt_text: Mapped[str] = mapped_column(Text, nullable=False)
    response_json: Mapped[dict[str, Any]] = mapped_column(JSON, nullable=False)
    license_tag: Mapped[str] = mapped_column(String(120), default="INSTITUTIONAL_APPROVED")
    dataset_version: Mapped[str] = mapped_column(String(30), default="v1.0")
    created_at: Mapped[datetime] = mapped_column(DateTime(timezone=True), default=utcnow)


class AuditLog(Base):
    __tablename__ = "audit_logs"
    id: Mapped[int] = mapped_column(Integer, primary_key=True)
    user_id: Mapped[int | None] = mapped_column(ForeignKey("users.id"))
    action: Mapped[str] = mapped_column(String(100), nullable=False, index=True)
    entity_type: Mapped[str] = mapped_column(String(60), nullable=False)
    entity_id: Mapped[str] = mapped_column(String(60), default="")
    details: Mapped[dict[str, Any]] = mapped_column(JSON, default=dict)
    created_at: Mapped[datetime] = mapped_column(DateTime(timezone=True), default=utcnow)


class QualityPolicy(Base):
    __tablename__ = "quality_policies"
    id: Mapped[int] = mapped_column(Integer, primary_key=True)
    name: Mapped[str] = mapped_column(String(180), nullable=False)
    version: Mapped[str] = mapped_column(String(40), default="0.1.0-draft", nullable=False)
    status: Mapped[str] = mapped_column(String(30), default="DRAFT", index=True)  # DRAFT | ACTIVE | ARCHIVED
    overall_pass_score: Mapped[float] = mapped_column(Float, default=0.0)  # Editable by admin before activation
    notes: Mapped[str] = mapped_column(Text, default="Editable initial draft policy. Final thresholds must be approved and activated by administrator.")
    activated_by: Mapped[int | None] = mapped_column(ForeignKey("users.id"))
    created_at: Mapped[datetime] = mapped_column(DateTime(timezone=True), default=utcnow)

    criteria: Mapped[list["QualityCriterion"]] = relationship(back_populates="policy", cascade="all, delete-orphan")


class QualityCriterion(Base):
    __tablename__ = "quality_criteria"
    id: Mapped[int] = mapped_column(Integer, primary_key=True)
    policy_id: Mapped[int] = mapped_column(ForeignKey("quality_policies.id", ondelete="CASCADE"), nullable=False, index=True)
    criterion_id: Mapped[str] = mapped_column(String(40), nullable=False)
    name: Mapped[str] = mapped_column(String(180), nullable=False)
    description: Mapped[str] = mapped_column(Text, nullable=False)
    weightage: Mapped[float] = mapped_column(Float, default=1.0)
    min_threshold: Mapped[float | None] = mapped_column(Float)  # Nullable in DRAFT until admin sets final threshold
    failure_type: Mapped[str] = mapped_column(String(20), default="SOFT_FAIL")  # HARD_FAIL | SOFT_FAIL
    validation_method: Mapped[str] = mapped_column(String(40), default="both")  # deterministic | critic | both
    mandatory: Mapped[bool] = mapped_column(Boolean, default=True)
    version: Mapped[str] = mapped_column(String(30), default="0.1.0")
    is_active: Mapped[bool] = mapped_column(Boolean, default=True)

    policy: Mapped["QualityPolicy"] = relationship(back_populates="criteria")


class QuestionIteration(Base):
    __tablename__ = "question_iterations"
    __table_args__ = (Index("ix_qiter_question_num", "question_id", "iteration_number"),)
    id: Mapped[int] = mapped_column(Integer, primary_key=True)
    question_id: Mapped[int] = mapped_column(ForeignKey("questions.id", ondelete="CASCADE"), nullable=False, index=True)
    iteration_number: Mapped[int] = mapped_column(Integer, nullable=False)
    stage_snapshot: Mapped[dict[str, Any]] = mapped_column(JSON, default=dict)  # generated/revised MCQ text
    critic_findings: Mapped[dict[str, Any]] = mapped_column(JSON, default=dict)
    weaknesses: Mapped[list[str]] = mapped_column(JSON, default=list)
    revision_instructions: Mapped[list[str]] = mapped_column(JSON, default=list)
    deterministic_checks: Mapped[dict[str, Any]] = mapped_column(JSON, default=dict)
    criterion_scores: Mapped[dict[str, float]] = mapped_column(JSON, default=dict)
    gate_decision: Mapped[str] = mapped_column(String(40), default="REVISE")  # PASS | REVISE | HUMAN_REVIEW_REQUIRED
    generator_model: Mapped[str] = mapped_column(String(180), default="")
    critic_model: Mapped[str] = mapped_column(String(180), default="")
    critic_independent: Mapped[bool] = mapped_column(Boolean, default=False)
    prompt_version: Mapped[str] = mapped_column(String(40), default="cm-iter-v1.0")
    ruleset_version: Mapped[str] = mapped_column(String(40), default="1.0.0")
    policy_version: Mapped[str] = mapped_column(String(40), default="0.1.0-draft")
    policy_status: Mapped[str] = mapped_column(String(30), default="DRAFT")
    created_at: Mapped[datetime] = mapped_column(DateTime(timezone=True), default=utcnow)


class SystemConfig(Base):
    __tablename__ = "system_configs"
    key: Mapped[str] = mapped_column(String(100), primary_key=True)
    value: Mapped[dict[str, Any]] = mapped_column(JSON, default=dict)
    updated_at: Mapped[datetime] = mapped_column(DateTime(timezone=True), default=utcnow, onupdate=utcnow)


class BenchmarkDataset(Base):
    __tablename__ = "benchmark_datasets"
    id: Mapped[int] = mapped_column(Integer, primary_key=True)
    name: Mapped[str] = mapped_column(String(200), unique=True, nullable=False)
    description: Mapped[str] = mapped_column(Text, default="")
    subject_code: Mapped[str] = mapped_column(String(30), default="COMM")
    is_locked: Mapped[bool] = mapped_column(Boolean, default=False)
    created_by: Mapped[int | None] = mapped_column(ForeignKey("users.id"))
    created_at: Mapped[datetime] = mapped_column(DateTime(timezone=True), default=utcnow)


class BenchmarkItem(Base):
    __tablename__ = "benchmark_items"
    id: Mapped[int] = mapped_column(Integer, primary_key=True)
    dataset_id: Mapped[int] = mapped_column(ForeignKey("benchmark_datasets.id", ondelete="CASCADE"), nullable=False, index=True)
    question_id: Mapped[int] = mapped_column(ForeignKey("questions.id", ondelete="CASCADE"), nullable=False)
    competency_code: Mapped[str] = mapped_column(String(40), default="")


class BenchmarkRun(Base):
    __tablename__ = "benchmark_runs"
    id: Mapped[int] = mapped_column(Integer, primary_key=True)
    dataset_id: Mapped[int] = mapped_column(ForeignKey("benchmark_datasets.id", ondelete="CASCADE"), nullable=False, index=True)
    model_label: Mapped[str] = mapped_column(String(160), nullable=False)
    provider: Mapped[str] = mapped_column(String(60), nullable=False)
    model_id: Mapped[str] = mapped_column(String(180), nullable=False)
    status: Mapped[str] = mapped_column(String(40), default="COMPLETED")
    metrics: Mapped[dict[str, Any]] = mapped_column(JSON, default=dict)  # Only observed metrics, never fabricated
    created_at: Mapped[datetime] = mapped_column(DateTime(timezone=True), default=utcnow)

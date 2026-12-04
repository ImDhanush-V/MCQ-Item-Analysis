"""Extract official Community Medicine topics & competencies verbatim from docs/Community medicine competencies.pdf."""
from __future__ import annotations

import json
import re
from pathlib import Path
import pymupdf


def clean(cell: str | None) -> str:
    return re.sub(r"\s+", " ", (cell or "")).strip()


def clean_topic_name(raw: str) -> str:
    # Strip trailing "Number of competencies..." even when concatenated without spaces
    s = re.split(r"Number\s*of\s*competenc", raw, maxsplit=1, flags=re.IGNORECASE)[0]
    s = re.sub(r"\s+", " ", s).strip(" :-")
    # Fix missing spaces in a couple of PDF topic headers
    fixes = {
        "Epidemiologyof communicable and non- communicable diseases": "Epidemiology of communicable and non-communicable diseases",
        "Demography andvital statistics": "Demography and vital statistics",
        "Hospitalwaste management": "Hospital waste management",
    }
    return fixes.get(s, s)


def extract() -> dict:
    root = Path(__file__).resolve().parent.parent
    pdf_path = root / "docs" / "Community medicine competencies.pdf"
    doc = pymupdf.open(str(pdf_path))

    topics: list[dict] = []
    competencies: list[dict] = []
    seen_codes: set[str] = set()

    for page_idx in range(2, len(doc)):
        page = doc[page_idx]
        for tbl in page.find_tables().tables:
            for row in tbl.extract():
                joined = " ".join(clean(c) for c in row if c)
                m_topic = re.search(r"Topic\s*(\d+)\s*:\s*(.+)$", joined, re.IGNORECASE)
                if m_topic:
                    tnum = int(m_topic.group(1))
                    tname = clean_topic_name(m_topic.group(2))
                    tcode = f"CM{tnum}"
                    if not any(t["code"] == tcode for t in topics):
                        topics.append({
                            "code": tcode,
                            "number": tnum,
                            "name": tname,
                            "label": f"Topic {tnum}: {tname}",
                        })
                    continue

                raw_code = clean(row[0] if len(row) > 0 else "")
                norm_code = re.sub(r"\s+", "", raw_code).upper()
                if re.match(r"^CM\d+\.\d+$", norm_code) and norm_code not in seen_codes:
                    seen_codes.add(norm_code)
                    # Filter empty spacer cells only after the fixed first 5 columns
                    desc = clean(row[1] if len(row) > 1 else "")
                    domain = clean(row[2] if len(row) > 2 else "")
                    level = clean(row[3] if len(row) > 3 else "")
                    core = clean(row[4] if len(row) > 4 else "")
                    tail = [clean(c) for c in row[5:] if clean(c)]
                    tlm = tail[0] if len(tail) > 0 else ""
                    assess = tail[1] if len(tail) > 1 else ""

                    tnum_code = int(norm_code.split(".")[0][2:])
                    tcode_from_id = f"CM{tnum_code}"
                    topic_match = next((t for t in topics if t["code"] == tcode_from_id), None)
                    tname_resolved = topic_match["label"] if topic_match else f"Topic {tnum_code}"

                    mcq_suitable = (
                        "K" in domain.upper()
                        and ("K" in level.upper() or "KH" in level.upper())
                    ) or ("Written" in assess and domain.upper() == "K")

                    competencies.append({
                        "code": norm_code,
                        "topic_code": tcode_from_id,
                        "topic_name": tname_resolved,
                        "description": desc,
                        "domain": domain,
                        "level": level,
                        "core": core,
                        "teaching_methods": tlm,
                        "assessment_methods": assess,
                        "mcq_suitable": mcq_suitable,
                    })

    doc.close()
    return {
        "source": "docs/Community medicine competencies.pdf (NMC GMER 2024)",
        "topics": topics,
        "competencies": competencies,
    }


def main() -> None:
    root = Path(__file__).resolve().parent.parent
    data = extract()
    assert len(data["topics"]) == 20, f"Expected 20 topics, got {len(data['topics'])}"
    assert len(data["competencies"]) == 136, f"Expected 136 competencies, got {len(data['competencies'])}"
    print(f"Verified exact count: {len(data['topics'])} topics, {len(data['competencies'])} competencies")
    for t in data["topics"]:
        cnt = sum(1 for c in data["competencies"] if c["topic_code"] == t["code"])
        print(f"  {t['code']}: {t['name']} ({cnt})")

    for out_rel in [
        "src/data/community_medicine_competencies.json",
        "backend/app/data/community_medicine_competencies.json",
    ]:
        out_path = root / out_rel
        out_path.parent.mkdir(parents=True, exist_ok=True)
        out_path.write_text(json.dumps(data, indent=2, ensure_ascii=False), encoding="utf-8")
        print("Wrote", out_path)


if __name__ == "__main__":
    main()

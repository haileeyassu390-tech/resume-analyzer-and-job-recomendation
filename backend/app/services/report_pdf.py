"""Professional, multi-page PDF rendering for saved resume analyses."""
from __future__ import annotations

from io import BytesIO
from xml.sax.saxutils import escape

from reportlab.lib import colors
from reportlab.lib.enums import TA_CENTER
from reportlab.lib.pagesizes import A4
from reportlab.lib.styles import getSampleStyleSheet, ParagraphStyle
from reportlab.lib.units import mm
from reportlab.platypus import (
    HRFlowable,
    KeepTogether,
    Paragraph,
    SimpleDocTemplate,
    Spacer,
    Table,
    TableStyle,
)


NAVY = colors.HexColor("#17324D")
TEAL = colors.HexColor("#087E8B")
PALE = colors.HexColor("#EEF5F8")
INK = colors.HexColor("#263746")
MUTED = colors.HexColor("#647789")


def _text(value: object, fallback: str = "Not available") -> str:
    value = str(value).strip() if value is not None else ""
    return escape(value or fallback).replace("\n", "<br/>")


def _list(value: object) -> list:
    return value if isinstance(value, (list, tuple)) else []


def _bullets(items: list, styles: dict, empty: str = "None recorded") -> list:
    if not items:
        return [Paragraph(_text(empty), styles["BodyMuted"])]
    return [Paragraph(f"• {_text(item)}", styles["Body"]) for item in items]


def _section(title: str, styles: dict) -> list:
    return [Paragraph(escape(title), styles["Section"]), HRFlowable(width="100%", thickness=0.8, color=TEAL, spaceAfter=7)]


def _draw_page(canvas, doc):
    canvas.saveState()
    width, height = A4
    canvas.setFillColor(NAVY)
    canvas.rect(0, height - 9 * mm, width, 9 * mm, stroke=0, fill=1)
    canvas.setFillColor(MUTED)
    canvas.setFont("Helvetica", 8)
    canvas.drawString(18 * mm, 12 * mm, "HAJOBEMA  |  Resume analysis report")
    canvas.drawRightString(width - 18 * mm, 12 * mm, f"Page {doc.page}")
    canvas.restoreState()


def build_resume_report_pdf(user, resume, recommendations: list[dict]) -> bytes:
    """Render current user, resume analysis and ranked recommendations to PDF bytes."""
    output = BytesIO()
    doc = SimpleDocTemplate(
        output,
        pagesize=A4,
        rightMargin=18 * mm,
        leftMargin=18 * mm,
        topMargin=18 * mm,
        bottomMargin=20 * mm,
        title="Resume Analysis Report",
        author="HAJOBEMA Resume Analyzer",
        subject="Resume analysis and job recommendations",
    )
    base = getSampleStyleSheet()
    styles = {
        "Title": ParagraphStyle("ReportTitle", parent=base["Title"], fontName="Helvetica-Bold", fontSize=22, leading=27, alignment=TA_CENTER, textColor=NAVY, spaceAfter=5),
        "Subtitle": ParagraphStyle("ReportSubtitle", parent=base["Normal"], fontSize=9, leading=13, alignment=TA_CENTER, textColor=MUTED, spaceAfter=12),
        "Section": ParagraphStyle("ReportSection", parent=base["Heading2"], fontName="Helvetica-Bold", fontSize=13, leading=17, textColor=NAVY, spaceBefore=13, spaceAfter=5, keepWithNext=True),
        "Subhead": ParagraphStyle("ReportSubhead", parent=base["Heading3"], fontName="Helvetica-Bold", fontSize=10, leading=14, textColor=TEAL, spaceBefore=7, spaceAfter=4, keepWithNext=True),
        "Body": ParagraphStyle("ReportBody", parent=base["BodyText"], fontName="Helvetica", fontSize=9, leading=13, textColor=INK, spaceAfter=4, wordWrap="CJK"),
        "BodyMuted": ParagraphStyle("ReportBodyMuted", parent=base["BodyText"], fontName="Helvetica-Oblique", fontSize=9, leading=13, textColor=MUTED, spaceAfter=4),
        "Small": ParagraphStyle("ReportSmall", parent=base["BodyText"], fontSize=8, leading=11, textColor=INK, wordWrap="CJK"),
        "TableHead": ParagraphStyle("ReportTableHead", parent=base["BodyText"], fontName="Helvetica-Bold", fontSize=8, leading=10, textColor=colors.white),
        "TableCell": ParagraphStyle("ReportTableCell", parent=base["BodyText"], fontSize=8, leading=11, textColor=INK, wordWrap="CJK"),
    }
    analysis = resume.analysis or {}
    contact = analysis.get("contact") or {}
    sections = analysis.get("sections") or {}
    skills_by_category = analysis.get("skills_by_category") or {}
    skills = _list(resume.skills)
    education = _list(resume.education)
    suggestions = _list(analysis.get("suggestions"))
    score = float(resume.ats_score or 0)
    word_count = analysis.get("word_count", 0)
    summary = (
        f"This report analyzes <b>{_text(resume.filename)}</b>. The resume received an ATS readiness score of "
        f"<b>{score:.0f}/100</b>, with {len(skills)} detected skills, "
        f"{float(resume.experience_years or 0):g} years of estimated experience, and {word_count} words. "
        f"It includes {len(recommendations)} ranked job recommendation(s) based on the current job listings."
    )

    story = [
        Spacer(1, 4 * mm),
        Paragraph("RESUME ANALYSIS REPORT", styles["Title"]),
        Paragraph("Personalized resume diagnostics and job matching", styles["Subtitle"]),
        Table([[Paragraph(f"<b>{_text(user.full_name)}</b><br/>{_text(user.email)}", styles["Body"]),
                Paragraph(f"<b>Resume</b><br/>{_text(resume.filename)}", styles["Body"]),
                Paragraph(f"<b>ATS score</b><br/><font color='{TEAL.hexval()}'><b>{score:.0f} / 100</b></font>", styles["Body"])]],
               colWidths=[doc.width / 3] * 3, style=TableStyle([
                   ("BACKGROUND", (0, 0), (-1, -1), PALE), ("BOX", (0, 0), (-1, -1), 0.5, colors.HexColor("#D8E4EA")),
                   ("INNERGRID", (0, 0), (-1, -1), 0.4, colors.HexColor("#D8E4EA")),
                   ("VALIGN", (0, 0), (-1, -1), "MIDDLE"), ("LEFTPADDING", (0, 0), (-1, -1), 9),
                   ("RIGHTPADDING", (0, 0), (-1, -1), 9), ("TOPPADDING", (0, 0), (-1, -1), 9), ("BOTTOMPADDING", (0, 0), (-1, -1), 9),
               ])),
        Spacer(1, 4 * mm),
        *_section("Analysis Summary", styles),
        Paragraph(summary, styles["Body"]),
        *_section("Resume Profile", styles),
        Paragraph(f"<b>Experience:</b> {_text(f'{float(resume.experience_years or 0):g} years')} &nbsp;&nbsp; <b>Word count:</b> {_text(word_count)}", styles["Body"]),
        Paragraph("<b>Education</b>", styles["Subhead"]), *_bullets(education, styles),
        Paragraph("<b>Contact information detected</b>", styles["Subhead"]),
        Paragraph(f"<b>Email:</b> {_text(contact.get('email'))} &nbsp;&nbsp; <b>Phone:</b> {_text(contact.get('phone'))}", styles["Body"]),
        Paragraph(f"<b>Links:</b> {_text(', '.join(contact.get('links') or []), 'None detected')}", styles["Body"]),
        Paragraph("<b>Standard sections detected</b>", styles["Subhead"]),
        Paragraph(", ".join(f"{name.title()} ({'present' if present else 'missing'})" for name, present in sections.items()) or "No section data available", styles["Body"]),
        *_section(f"Extracted Skills ({len(skills)})", styles),
    ]
    if skills_by_category:
        for category, category_skills in skills_by_category.items():
            story.append(Paragraph(_text(category), styles["Subhead"]))
            story.append(Paragraph(_text(", ".join(map(str, _list(category_skills))), "None detected"), styles["Body"]))
    else:
        story.extend(_bullets(skills, styles, "No skills detected"))

    story.extend([*_section("Resume Improvement Suggestions", styles), *_bullets(suggestions, styles)])
    story.extend(_section(f"Job Recommendations ({len(recommendations)})", styles))
    if not recommendations:
        story.append(Paragraph("No job recommendations are available because there are no active job listings.", styles["BodyMuted"]))
    for rank, item in enumerate(recommendations, start=1):
        job = item["job"]
        score_cell = f"{float(item.get('score', 0)):.0f}% match"
        details = [
            Paragraph(f"{rank}. {_text(job.title)}  <font color='{TEAL.hexval()}'><b>{score_cell}</b></font>", styles["Subhead"]),
            Paragraph(f"<b>{_text(job.company)}</b> &nbsp; | &nbsp; {_text(job.location)} &nbsp; | &nbsp; {_text(job.job_type)}", styles["Body"]),
            Paragraph(f"<b>Fit scores:</b> Skills {float(item.get('skill_match', 0)):.0f}% &nbsp; · &nbsp; Text {float(item.get('text_similarity', 0)):.0f}% &nbsp; · &nbsp; Experience {float(item.get('experience_fit', 0)):.0f}%", styles["Body"]),
            Paragraph(f"<b>Matched skills:</b> {_text(', '.join(item.get('matched_skills') or []), 'None')}", styles["Body"]),
            Paragraph(f"<b>Missing skills:</b> {_text(', '.join(item.get('missing_skills') or []), 'None')}", styles["Body"]),
            Paragraph(f"<b>Additional profile skills:</b> {_text(', '.join(item.get('extra_skills') or []), 'None')}", styles["Body"]),
            Paragraph(f"<b>Required skills:</b> {_text(', '.join(job.required_skills or []), 'Not specified')}", styles["Body"]),
            Paragraph(f"<b>Minimum experience:</b> {_text(f'{float(job.min_experience or 0):g} years')} &nbsp; | &nbsp; <b>Feedback:</b> {_text('Relevant' if item.get('user_feedback') is True else 'Not relevant' if item.get('user_feedback') is False else 'Not provided')}", styles["Body"]),
            Paragraph("<b>Description</b>", styles["Body"]),
            Paragraph(_text(job.description), styles["Small"]),
            Paragraph("<b>Resume tips for this role</b>", styles["Body"]),
            *_bullets(_list(item.get("improvement_tips")), styles),
            Spacer(1, 3 * mm),
        ]
        story.append(KeepTogether(details))

    doc.build(story, onFirstPage=_draw_page, onLaterPages=_draw_page)
    return output.getvalue()

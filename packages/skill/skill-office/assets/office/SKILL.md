---
name: office
description: Create, read, edit, and validate Word, PowerPoint, and Excel files; render Office files and PDFs; convert or recalculate. Load first to enable document_render, document_convert, document_recalculate.
---

# Office tasks

`document_render`, `document_convert`, and `document_recalculate` become available on the next step; if one is missing later, load `office` again. Bundled Python includes `pypdf` for existing PDFs.

- python-docx, python-pptx, and openpyxl cannot open legacy `.doc`, `.ppt`, or `.xls` files; convert them with `document_convert` first.
- **Template preservation (strict)**: NEVER modify or overwrite a user-provided template file in place unless the user explicitly asks to overwrite it. Always copy the template first (e.g. `shutil.copy2`) and save the generated deliverable under a clear, task-specific new filename (such as `<Topic>_YYYYMMDD.docx`), leaving the original template completely untouched. NEVER back up, rename, or deliver an Office document (`.docx`/`.xlsx`/`.pptx`) with a `.zip` extension.
- **Word typography & layout**: change text inside runs (`paragraph.text = ...` drops run formatting); always set `w:eastAsia` font alongside `run.font.name` for CJK text. Echo the template's primary brand color for headings and table accents, add light shading and clean cell padding to tables, and ALWAYS set `paragraph_format.keep_with_next = True` on every heading and figure/image paragraph so no heading is orphaned at a page bottom and no caption splits from its image.
- **Genre-adaptive structure**: match structure to the document type rather than forcing a rigid layout. For analytical, investigative, research, or proposal documents, lead with a concise executive summary / key takeaway, use clear multi-level headings and structured lists, and provide concrete actionable conclusions; for forms, contracts, notices, or strict fill-in templates, faithfully preserve the template's exact fields and visual layout.
- PowerPoint: python-pptx cannot measure whether text fits its box; render changed slides to check overflow and overlap.
- Excel: openpyxl writes formulas without calculated values; use `document_recalculate` when results must show. Writing a pandas DataFrame over an existing workbook drops its other sheets, formulas, and formatting.

# Report and Slide Generation Guide

## Do not upload every file

Use the curated bundles below. Some files describe implementation history and
can conflict with the completed system. The progress report describes the old
Streamlit plan. The final system uses React and Vite.

## Final report bundle

Upload these files to the report generator:

1. `final_report_draft.md`
2. `final_report_evidence.md`
3. `report_figures.md`
4. `requirements.md`
5. `verification.md`
6. `erds/normalisation_erd.md`
7. `data_quality_audit.md`
8. `briefs/Rubrics.md`
9. `briefs/INF2003_project_description.pdf`
10. The six PNG files in `figures/`
11. The official XSite final-report template

Do not upload the progress-report PDF as a factual source for the completed
architecture. Use it only when the report needs a short statement about the
change from Streamlit to React.

## Report generation prompt

Copy this prompt after uploading the report bundle:

```text
Create the final INF2003 project report for Team P3-08.

Use final_report_draft.md as the writing base. Use
final_report_evidence.md as the source of truth for every number, feature,
technology, test result, and limitation. Use report_figures.md for figure
selection and captions.

Follow the official project template. Use Calibri Body at 12 pt. Keep the
report body within 10 pages. The cover page, references, and appendix do not
count toward the body limit.

Cover the background, datasets, relational design, PostgreSQL implementation,
MongoDB design, cross-database workflow, application functions, analysis,
results, testing, performance, limitations, reflection, and conclusion.

Keep the completed frontend as React and Vite. Do not describe Streamlit as
the final interface. Do not invent features, results, citations, or team
contributions. Do not state that proximity caused a price difference.
Distances are straight-line geographical distances, not routes or travel
times. AF-05 is implemented. AF-01 to AF-04 are future work.

Keep the writing direct and academic. Explain why each database technique is
relevant to a user workflow. Discuss implications and limitations beside the
results. Use the supplied figures only where they support a rubric point.

Return an editable document and a PDF-ready version. Mark any missing team
contribution information for confirmation rather than inventing it.
```

## Presentation bundle

Upload these files to the slide generator:

1. `presentation_plan.md`
2. `demo_script.md`
3. `final_report_evidence.md`
4. `report_figures.md`
5. `briefs/Rubrics.md`
6. `briefs/INF2003_project_description.pdf`
7. The six PNG files in `figures/`

## Slide generation prompt

Copy this prompt after uploading the presentation bundle:

```text
Create a 12-slide, 16:9 presentation for the INF2003 HDBMS project.

Follow presentation_plan.md exactly for slide order, timing, claims, and
proposed speakers. Follow the project brief order: background and story,
relational database, relational demonstration, NoSQL design and demonstration,
SQL versus NoSQL comparison, optional performance analysis, limitations, and
conclusion.

Use the HDBMS palette: navy #153d52, green #067361, amber #e3a13b, off-white
#edf3f1, and dark ink #102c35. Use one sans-serif font. Use at least 30 pt for
headings and 20 pt for body text. Keep one main claim and one main visual on
each slide.

Use final_report_evidence.md as the source of truth. Do not invent results or
features. Keep causal limitations visible. Show the PostgreSQL and MongoDB
comparison on a slide, not only in speaker notes.

Use the supplied screenshots and captions. Keep each speaker name in the
lower-left corner during that speaker's slides. Add concise speaker notes that
fit the timing in presentation_plan.md. Keep the planned duration below nine
minutes so the final video stays below the 10-minute limit.

Return an editable PPTX. Do not add decorative stock images or dense code
screenshots.
```

## Generation review

After generation, compare the report and slides with these files:

- `final_rubric_audit.md`
- `submission_checklist.md`
- `final_report_evidence.md`

Reject or correct the generated artifact when it:

1. Uses a number that is not in the evidence pack.
2. Describes a future feature as implemented.
3. Calls geographical distance walking distance.
4. Claims that an amenity caused a price change.
5. Describes Streamlit as the final interface.
6. Omits the SQL and NoSQL comparison.
7. Omits methods, results, implications, or limitations.
8. Exceeds the report or video limit.
9. Assigns a team contribution without confirmation.
10. Uses a screenshot from an older interface.

## Files that require group input

The group must provide these facts before final export:

- Confirmed contribution for each member
- Confirmed slide and video assignment for each member
- Official XSite report template
- Final report body page count
- Final video duration
- Final source archive hash

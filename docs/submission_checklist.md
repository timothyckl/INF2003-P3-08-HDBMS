# Submission Checklist

## Final report

1. Use the official XSite template.
2. Use Calibri Body at 12 pt.
3. Keep the report body within 10 pages.
4. Keep the cover page, references, and appendix outside the body count.
5. Replace the contribution note with confirmed final work.
6. Include dataset, design, implementation, analysis, discussion, and reflection.
7. State analytical limits beside the findings.
8. Use the approved figures and captions.
9. Export the final report to PDF.
10. Open the PDF and inspect every page at 100 percent zoom.

## Slides and video

1. Use the 12-slide presentation plan.
2. Follow the required order from the project brief.
3. Make the SQL and NoSQL comparison visible.
4. Give every member a speaking part.
5. Show the current speaker's name.
6. Rehearse the exact demonstration script.
7. Use a disposable database for any write demonstration.
8. Keep the final video below 10 minutes.
9. Play the exported video from start to finish.
10. Confirm that audio, text, cursor movement, and speaker names are clear.

## Source package

Run these commands from a clean final commit:

```powershell
git status --short
powershell -ExecutionPolicy Bypass -File scripts/package_source.ps1
```

The script packages tracked source and data. It excludes `.env`, `.git`,
`.venv`, `node_modules`, cache files, and frontend build output. It reports the
archive size and SHA-256 hash.

Inspect the archive before submission:

1. Extract it into a new temporary folder.
2. Follow the README from the extracted copy.
3. Make sure that `.env.example` is present and `.env` is absent.
4. Make sure that the five source datasets are present.
5. Make sure that `docs/user_manual.md` is present.
6. Run the backend tests.
7. Run the frontend tests and production build.
8. Start Docker, Flask, and Vite.
9. Complete one search, comparison, map, Insights, and Admin sign-in workflow.

## Final quality commands

```powershell
python -m pytest -q
python -m black --check --line-length 79 src
python -m flake8 src
python -m mypy src/hdbms
python -m hdbms.cli audit
python -m hdbms.cli benchmark --runs 5
git diff --check
cd frontend
npm ci
npm test
npm run build
npm audit --omit=dev
```

Do not run write-producing integration tests against the imported project
databases.

## Security and privacy

1. Do not include `.env` in any archive.
2. Do not show the administrator password in the video.
3. Do not show personal browser tabs or notifications.
4. Do not publish a OneMap API key.
5. Do not expose the Flask or Vite development server to the public Internet.
6. Make sure that the GitHub link is accessible if the submission uses it.

## Submission contents

Make sure that the final submission contains the required files:

- Final report PDF
- Presentation PPTX
- Presentation video MP4
- Source archive ZIP
- User manual inside the source archive
- Data inside the source archive

Open every submitted file after upload. Compare its size with the local file.
Keep the local SHA-256 hash for the source archive.

## Final sign-off

Record the final values before submission:

| Control | Final value |
|---|---|
| Final commit | Fill before packaging |
| Source archive SHA-256 | Fill after packaging |
| Report body pages | Fill after PDF export |
| Video duration | Fill after export |
| All five members present | Yes or no |
| README tested from extracted archive | Yes or no |
| Uploaded files reopened | Yes or no |
| Peer review completed | Yes or no |

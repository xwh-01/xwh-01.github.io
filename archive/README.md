# Archive

This directory keeps recoverable material that is not part of the running notebook.

- `imagegen/production/`: final generation sources, chroma-key originals and alpha QA contact sheet
- `imagegen/experiments/`: superseded v1–v3 maps, prompts and the old layer script
- `legacy-public-assets/`: unused underwater-workbench art, old map variants, reference characters
  and unused episode stills moved out of `public/`
- `legacy-config/`: superseded template marker and duplicate launcher

Nothing under `archive/` is served by `server.js`. The active site only loads files under
`public/`. Restore an archived file only after adding an explicit runtime reference and updating
the integrity tests.

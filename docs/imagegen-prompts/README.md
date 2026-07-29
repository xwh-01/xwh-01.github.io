# Final prompt set

These five prompt specifications are the normalized production prompts used with Codex's
built-in image generation tool:

1. `01-map-background.txt` → `public/assets/ayakashi/generated/natsume-map-background-v4.png`
2. `02-nyanko-madara.txt` → `public/assets/ayakashi/generated/nyanko-madara-v4.png`
3. `03-misuzu.txt` → `public/assets/ayakashi/generated/misuzu-v4.png`
4. `04-hinoe.txt` → `public/assets/ayakashi/generated/hinoe-v4.png`
5. `05-little-fox.txt` → `public/assets/ayakashi/generated/little-fox-v4.png`

Character sources were generated on flat chroma-key backgrounds. Final transparent files were
produced locally with the bundled `remove_chroma_key.py` helper using border auto-key sampling,
soft matte, thresholds 12/220 and despill. The visible alpha results were checked together on a
checkerboard contact sheet before integration; that sheet is archived as
`archive/imagegen/production/alpha-contact-v4.jpg`.

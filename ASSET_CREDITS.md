# Asset Credits

The following scene photographs are stored locally under `public/assets/notebook/` as fallback
room scenery and are used under the Pexels license:

- `village-sunset.jpg`: [Idyllic Rural Japanese Landscape at Sunset](https://www.pexels.com/photo/idyllic-rural-japanese-landscape-at-sunset-30799478/) by Dr. Mohammad Hoque.
- `old-house.jpg`: [Traditional Japanese House Village in Kanagawa](https://www.pexels.com/photo/traditional-japanese-house-village-in-kanagawa-36195485/) by Patch.
- `wooden-alley.jpg`: [Pexels photo 31395627](https://www.pexels.com/photo/31395627/).
- `forest-shrine.jpg`: [Pexels photo 32957863](https://www.pexels.com/photo/32957863/).

License: [Pexels License](https://www.pexels.com/license/).

The paper texture, fireflies, mist, seals and small spirit characters are project-native CSS artwork.

## Final generated homepage assets

The final homepage bitmap assets were generated with Codex's built-in image generation tool for
this private notebook. No SVG or CSS illustration substitutes are used for the map or characters.

- `public/assets/ayakashi/generated/natsume-map-background-v4.png`: continuous 16:9 rural map.
- `public/assets/ayakashi/generated/natsume-landmarks-v4.png`: transparent foreground location
  layer extracted from the generated background so every landmark remains pixel-aligned.
- `public/assets/ayakashi/generated/nyanko-madara-v4.png`: full-body Nyanko-sensei and Madara group.
- `public/assets/ayakashi/generated/misuzu-v4.png`: complete four-legged Misuzu scene pose.
- `public/assets/ayakashi/generated/hinoe-v4.png`: complete shrine-path Hinoe scene pose.
- `public/assets/ayakashi/generated/little-fox-v4.png`: complete mountain-path Little Fox pose.

The four character sources were generated against flat chroma-key backgrounds, then converted
locally to alpha PNGs with the bundled ImageGen chroma-key removal helper. The generated sources
and the derived location layer are archived under `archive/imagegen/production/`. Exact final
prompt specifications are stored under `docs/imagegen-prompts/`. The deterministic
location-layer recipe is `scripts/build-map-landmarks.py`; the reviewed alpha contact sheet is
`archive/imagegen/production/alpha-contact-v4.jpg`.

Earlier map experiments and unused legacy workbench art are retained under `archive/` as
unreferenced backups. They are outside `public/` and cannot be loaded by the final homepage.

## Natsume's Book of Friends reference assets

The private local notebook retains character artwork and episode stills downloaded from the
[official Natsume's Book of Friends anime website](https://www.natsume-anime.jp/). They are
stored locally so the notebook does not depend on image hotlinks.

- Character artwork: Nyanko-sensei / Madara, Misuzu, Hinoe, Little Fox and Takashi Natsume. The
  original Misuzu, Hinoe and Little Fox references are archived under
  `archive/legacy-public-assets/ayakashi/`; they are not overlaid directly on the final map.
  Natsume and the Nyanko fallback remain in `public/assets/ayakashi/` for the ritual transition.
- Episode stills: season 1, season 3, season 4 and season 7 introduction galleries.
- Copyright: Yuki Midorikawa, Hakusensha and the Natsume's Book of Friends production committee.

These assets are included only for the owner's private, local fan notebook. Remove or replace
them with licensed artwork before publishing or distributing the project.

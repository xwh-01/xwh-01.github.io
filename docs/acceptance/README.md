# Browser acceptance evidence

Captured with the real in-app browser against `http://127.0.0.1:4178/`.

## Viewports

- `home-1280x720.png`: complete desktop map at 1280 × 720.
- `home-1280x720-focus.png`: keyboard focus on Misuzu, including lift, focus ring, shadow and
  the name/count wooden sign.
- `home-1440x900.png`: complete desktop map at 1440 × 900.
- `home-mobile-390x844-left.png`: left edge of the mobile map with Misuzu at the ancient tree.
- `home-mobile-390x844-center.png`: initial mobile view at 390 × 844.
- `home-mobile-390x844-right.png`: same mobile viewport after horizontal exploration to Hinoe
  and the Little Fox.
- `name-ritual-projects.png`: the existing paper-name release transition in progress.

At 1440 × 900, both `documentElement.scrollWidth` and `body.scrollWidth` were 1440 pixels.
At 390 × 844, both were 390 pixels while the internal map canvas was 1355 pixels wide and
scrollable from 0 through 965 pixels.

## Click verification

Each independent map entry was clicked once:

- Nyanko-sensei and Madara → heading `猫咪老师的家`
- Misuzu → heading `三篠的行旅`
- Hinoe → heading `丙的收藏`
- Little Fox → heading `小狐狸的山`

The name-release transition was observed before every destination. The captured transition
shows `三篠` returning to `东方之森`.

The persistent `妖怪邮驿` header entry was also clicked and verified against the destination
heading `妖怪邮驿`.

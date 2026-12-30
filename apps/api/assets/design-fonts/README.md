# Design fonts (server drawing, rt612)

The faces the post designs are drawn in when the API draws them itself
(`src/content/design-server.ts`). The browser gets the same faces from
next/font; these files are the same Google Fonts, as static WOFF2 subsets
(latin + vietnamese):

Anton · Fraunces · Cormorant Garamond · Space Mono · Patrick Hand · Be Vietnam Pro ·
Phudu · Water Brush · Sansita Swashed · Sedgwick Ave Display · Yeseva One (rt741)

All are licensed under the SIL Open Font License 1.1, which allows bundling
and redistribution with software. https://openfontlicense.org

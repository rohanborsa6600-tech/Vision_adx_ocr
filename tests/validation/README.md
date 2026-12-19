# Independent evaluation fixtures

These data are for evaluation only. The application never reads this folder.
The references and images were prepared without running OCR on these samples.
They were held out from the initial engine and parameter design. The first
evaluation identified distracting punctuation and number suggestions. Review
filtering was tightened afterwards. Keep this distinction in reports and reserve
new unseen pages before tuning further. Do not replace references with OCR.

- `river`, `rain`, `marks`, `vowels`, `single`, `velanti`, `reph`, `anusvara`,
  `market`, `library`, `train`, `clinic`, `smoke` and `mill` are newly composed
  synthetic examples. The tables are aligned with whitespace. The two mixed
  pages include English. The last two have 2.5° rotation, blur, reduced
  contrast and seeded speckle (25). No customer files were used.
- `old_ovi` and `old_dasbodh` are modern typesettings of short public-domain
  opening passages from Dnyaneshwar's *Dnyaneshwari* and Samarth Ramdas's
  *Dasbodh*. They assess historical language, not paper or original typography.
- Synthetic pages were rasterized with Pillow/RAQM and Noto Sans Devanagari,
  Noto Serif Devanagari and Noto Sans (SIL Open Font License). No font
  binaries or embedded fonts are distributed.
- `lan54` and `lan70` are real scan excerpts from C. R. Lanman's *A Sanskrit
  Reader, with Vocabulary and Notes* (1906 issue, Ginn and Company), printed
  pages 22 and 38. Public-domain text and mechanically reproduced scan,
  Internet Archive digitization via [the pinned scan collection](https://github.com/sanskrit-lexicon-scans/lan/tree/359144209c0c8c3b4eee6e57fda2eb9fa49abc1b/pdfpages).
  These are Sanskrit in Devanagari and are scored separately. They are not
  Marathi scans. The reference lines are manual transcriptions and can contain
  transcription errors. No claim of independent double transcription is made.

Scan reproduction with Poppler and ImageMagick, from the linked pdfpages folder:

```sh
pdftoppm -scale-to 2200 -png -singlefile lan_054.pdf page54
pdftoppm -scale-to 2200 -png -singlefile lan_070.pdf page70
convert page54.png -crop 810x279+390+958 +repage lan54.png
convert page70.png -crop 930x140+322+666 +repage lan70.png
```

Source PDF SHA-256 values, in order:

```
d23ec71e9278bdacdcc2dac0618b0832bc298fdec466fd4d55a2312fa222f851
4f5a7aaf603f76b7584e137ee240b4e259d16afa9f0f4cc78ee013cd5c7f5936
```

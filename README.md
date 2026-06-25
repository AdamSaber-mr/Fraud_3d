# De stad van transacties

> Een scroll-gedreven, cinematografisch 3D-webverhaal dat uitlegt hoe machine learning
> fraude vindt in betalingstransacties.

## Wat is dit?

**De stad van transacties** ("The city of transactions") is een interactief eenpagina-
verhaal (SPA) in het Nederlands. Je scrolt door een gloeiende nachtstad waarin **elk
gebouw één betalingstransactie** is. Onderweg legt het verhaal in begrijpelijke taal uit
hoe een **Isolation Forest** — een vorm van **unsupervised anomaliedetectie** — zeldzame,
afwijkende transacties opspoort zonder dat er fraude-labels nodig zijn. Het verhaal
eindigt in een **dashboard** met gescoorde demo-transacties, elk met een risicoscore en
een verdict: **NORMAAL**, **VERDACHT** of **FRAUDE**.

## Tech stack

- **React 18**
- **Vite 5** (build tool / dev server)
- **Three.js r128** (WebGL2 3D-rendering)
- **Postprocessing**: bloom, depth-of-field (DOF), reflector

## Features

- **Scroll-gedreven 3D-stad** — een cinematografische camerareis door een nachtelijke
  skyline die op het scrollen reageert.
- **Isolation Forest-visualisatie** — een visuele uitleg van hoe afwijkende transacties
  met weinig willekeurige splitsingen worden geïsoleerd.
- **Oprijzende transacties** — gebouwen die als transacties opkomen; verdachte exemplaren
  lichten op in fraude-rood.
- **Dashboard** — demo-transacties met risicoscore en verdict (NORMAAL / VERDACHT /
  FRAUDE).

## Projectstructuur

```
src/
  main.jsx                      App-entry: mount React in de DOM.
  App.jsx                       Root-component; zet het verhaal en het dashboard samen.
  story/
    StoryEngine.js              Scroll-/tijd-aansturing: koppelt scrollpositie aan
                                camera, scenestaten en animatiefasen.
    StadVanTransacties.jsx      De 3D-scene: Three.js-stad, transacties als gebouwen,
                                Isolation-Forest-visualisatie, postprocessing.
  dashboard/                    Het afsluitende dashboard met gescoorde demo-transacties
                                (risicoscore + verdict).
public/                         Statische assets (favicon, og-image, robots.txt,
                                sitemap.xml, llms.txt, manifest, _headers).
```

## Aan de slag

```bash
npm install      # dependencies installeren
npm run dev      # lokale dev-server (Vite) starten
npm run build    # productiebuild naar dist/
npm run preview  # de productiebuild lokaal bekijken
```

## Browservereisten

Vereist een moderne browser met **WebGL2** en goede hardwareversnelling. Recente versies
van Chrome, Edge, Firefox en Safari worden ondersteund. Voor de soepelste ervaring wordt
een dGPU/krachtige iGPU aangeraden.

## Toegankelijkheid & performance

- Het verhaal leunt sterk op beweging en 3D; respecteer waar mogelijk
  `prefers-reduced-motion` en bied tekstuele context bij de visuele uitleg.
- Postprocessing (bloom, DOF, reflector) is zwaar; houd rekening met minder krachtige
  apparaten en schaal kwaliteit/effecten zo nodig terug.
- Belangrijke inhoud (de uitleg en het dashboard) blijft begrijpelijk los van de 3D-flair.

## SEO & beveiliging

- Beveiligingsbeleid en hardening: zie **[SECURITY.md](SECURITY.md)**. De
  [`public/_headers`](public/_headers) dekt Netlify/Cloudflare Pages; SECURITY.md bevat
  equivalente snippets voor Vercel, nginx en Apache.
- SEO-bestanden in `public/`: `robots.txt`, `sitemap.xml`, `llms.txt`, `site.webmanifest`,
  `favicon.svg`, `og-image.svg`.
- **Let op:** overal waar een absolute URL staat, wordt de placeholder
  `https://your-domain.example` gebruikt. **Vervang deze door het echte productiedomein**
  (find-and-replace) voordat je live gaat — controleer `robots.txt`, `sitemap.xml`,
  `llms.txt` en de meta-tags in `index.html`.

## Credits

Gemaakt door **Adam Saber** — adamsaber.db@gmail.com

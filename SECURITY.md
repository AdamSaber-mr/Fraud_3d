# Security Policy — De stad van transacties

This document describes how to report security issues and how the project is hardened.
"De stad van transacties" is a static single-page app (SPA) built with React + Vite +
Three.js. There is **no backend** and **no server-side data processing**: the production
output is a folder of static assets (`dist/`).

## Reporting a vulnerability

If you discover a security issue, please report it privately by email:

- **adamsaber.db@gmail.com**

Please include a clear description, reproduction steps, and (if possible) a proof of
concept. Allow reasonable time for a fix before any public disclosure. Thank you.

## Security headers

The app is served with a strict set of HTTP security headers. The repository ships a
[`public/_headers`](public/_headers) file that **Netlify** and **Cloudflare Pages**
apply automatically. The headers are:

- `Content-Security-Policy` — restricts sources to `'self'` (scripts only from same
  origin; styles from same origin plus inline and Google Fonts CSS; fonts from same
  origin and Google Fonts; images from same origin and `data:`; web workers from same
  origin and `blob:`); blocks objects, framing, and external base URIs; upgrades
  insecure requests.
- `X-Content-Type-Options: nosniff`
- `Referrer-Policy: strict-origin-when-cross-origin`
- `X-Frame-Options: DENY`
- `Permissions-Policy: geolocation=(), microphone=(), camera=(), interest-cohort=()`
- `Strict-Transport-Security: max-age=63072000; includeSubDomains; preload`

> Note: the `worker-src 'self' blob:` directive is required because Three.js /
> postprocessing may instantiate web workers from `blob:` URLs. `style-src` allows
> `'unsafe-inline'` because some inline styles are injected at runtime; scripts are
> **not** allowed to run inline.

### Equivalent configuration for other platforms

#### Vercel (`vercel.json`)

```json
{
  "headers": [
    {
      "source": "/(.*)",
      "headers": [
        { "key": "Content-Security-Policy", "value": "default-src 'self'; script-src 'self'; style-src 'self' 'unsafe-inline' https://fonts.googleapis.com; font-src 'self' https://fonts.gstatic.com; img-src 'self' data:; connect-src 'self'; worker-src 'self' blob:; object-src 'none'; base-uri 'self'; frame-ancestors 'none'; form-action 'self'; upgrade-insecure-requests" },
        { "key": "X-Content-Type-Options", "value": "nosniff" },
        { "key": "Referrer-Policy", "value": "strict-origin-when-cross-origin" },
        { "key": "X-Frame-Options", "value": "DENY" },
        { "key": "Permissions-Policy", "value": "geolocation=(), microphone=(), camera=(), interest-cohort=()" },
        { "key": "Strict-Transport-Security", "value": "max-age=63072000; includeSubDomains; preload" }
      ]
    },
    {
      "source": "/assets/(.*)",
      "headers": [
        { "key": "Cache-Control", "value": "public, max-age=31536000, immutable" }
      ]
    }
  ]
}
```

#### nginx

```nginx
add_header Content-Security-Policy "default-src 'self'; script-src 'self'; style-src 'self' 'unsafe-inline' https://fonts.googleapis.com; font-src 'self' https://fonts.gstatic.com; img-src 'self' data:; connect-src 'self'; worker-src 'self' blob:; object-src 'none'; base-uri 'self'; frame-ancestors 'none'; form-action 'self'; upgrade-insecure-requests" always;
add_header X-Content-Type-Options "nosniff" always;
add_header Referrer-Policy "strict-origin-when-cross-origin" always;
add_header X-Frame-Options "DENY" always;
add_header Permissions-Policy "geolocation=(), microphone=(), camera=(), interest-cohort=()" always;
add_header Strict-Transport-Security "max-age=63072000; includeSubDomains; preload" always;

# Immutable caching for hashed assets
location /assets/ {
    add_header Cache-Control "public, max-age=31536000, immutable" always;
}
```

#### Apache (`.htaccess`)

```apache
<IfModule mod_headers.c>
    Header always set Content-Security-Policy "default-src 'self'; script-src 'self'; style-src 'self' 'unsafe-inline' https://fonts.googleapis.com; font-src 'self' https://fonts.gstatic.com; img-src 'self' data:; connect-src 'self'; worker-src 'self' blob:; object-src 'none'; base-uri 'self'; frame-ancestors 'none'; form-action 'self'; upgrade-insecure-requests"
    Header always set X-Content-Type-Options "nosniff"
    Header always set Referrer-Policy "strict-origin-when-cross-origin"
    Header always set X-Frame-Options "DENY"
    Header always set Permissions-Policy "geolocation=(), microphone=(), camera=(), interest-cohort=()"
    Header always set Strict-Transport-Security "max-age=63072000; includeSubDomains; preload"

    <FilesMatch "\.(js|css|woff2|svg|png|jpg|jpeg|webp)$">
        Header set Cache-Control "public, max-age=31536000, immutable"
    </FilesMatch>
</IfModule>
```

## Structured data (JSON-LD)

`index.html` may contain inline **JSON-LD** (`<script type="application/ld+json">`) for
SEO/structured data. This is **non-executable data**, not JavaScript: the browser does
not run it as code, and the Content-Security-Policy's `script-src 'self'` does not block
it because it is parsed as data, not executed. It carries no security risk.

## Known dependency advisory (development-only)

- **esbuild / Vite — GHSA-67mh-4wv8-2f99**: a development-server advisory that allows
  any website to send requests to and read responses from the local Vite dev server.
  - **Impact:** affects **only** the local `npm run dev` server. It does **not** affect
    the production build (`vite build`), which emits static files with no dev server.
  - **Mitigation:** do not expose the dev server to untrusted networks; develop on
    `localhost`. The production deployment is unaffected.
  - **Status:** a full fix requires a **breaking major upgrade of Vite**, so it is
    **deferred** until that upgrade is scheduled. Tracked and revisited on dependency
    updates.

## Dependency-update guidance

- Run `npm audit` regularly and review advisories; prioritize anything affecting
  **production** builds over development-only issues.
- Keep React, Vite, and Three.js reasonably current; test the 3D scene and dashboard
  after upgrades (WebGL/postprocessing can be sensitive to renderer changes).
- Use `npm outdated` to see available updates; prefer minor/patch updates routinely and
  schedule major upgrades (e.g. Vite) deliberately, with a smoke test of `npm run dev`,
  `npm run build`, and `npm run preview`.
- Pin/commit `package-lock.json` so builds are reproducible.

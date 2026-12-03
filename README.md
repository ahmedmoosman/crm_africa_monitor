# Africa Critical Minerals Policy Monitor

Government policy measures on critical minerals in 15 African countries, 2023–2026, as reported by the press and official sources.

This repository holds the website only: a [Quarto](https://quarto.org) site whose pages are drawn in the browser by `monitor.js` from the measures in `data.js`. The pipeline that collects and classifies the articles is kept elsewhere.

## Publishing

Every push to `main` runs `.github/workflows/publish.yml`, which renders the site and publishes it with GitHub Pages. In the repository settings, Pages must have **Source: GitHub Actions**.

## Preview on your computer

```
quarto preview
```

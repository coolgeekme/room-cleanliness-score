# TidyScore

A private, browser-based room cleanliness comparison tool. Upload a clean baseline and a current photo to receive a relative cleanliness score, area breakdown, and visual change heatmap.

**Live app:** https://room-cleanliness-score.vercel.app

## Privacy

All image analysis runs in the browser. Photos are never uploaded to a server. The baseline can be retained locally in IndexedDB on the current device.

## Accuracy

For comparable scores, photograph the same room from roughly the same position and angle. The score measures visual change from the baseline; it is not a hygiene, safety, or medical assessment.

## Development

```bash
npm install
npm run typecheck
npm test
npm run build
npm run dev
```

## Deployment

The project is a Vite SPA configured for Vercel. Production output is written to `dist/`.

## License

MIT

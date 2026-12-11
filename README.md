# AuraUp

A Vue 3 + Vite app for configuring timed math challenges, tracking each child's progress, and sharing a student challenge view over your home Wi-Fi.

## Run on your laptop

```sh
npm install
npm run dev
```

The dev server binds to the local network. Open the LAN URL printed by Vite on your laptop, then use **Copy iPad challenge link** from the setup panel and open that link on the iPad while both devices are on the same Wi-Fi. The server stores shared settings, child profiles, and results in `data/shared-state.json` on the laptop. Keep the laptop and dev server running during practice.

## Structure

- `src/domain/operations.js` defines operation metadata and question rules so new operations can be added in one place.
- `src/domain/questions.js` handles weighted question selection.
- `src/domain/storage.js` handles browser-local fallback and first-run migration.
- `src/components/NumberMatrix.vue`, `DualRangeSlider.vue`, and `TimingProgressChart.vue` provide reusable practice and reporting views.
- `src/App.vue` coordinates parent setup, child-specific stats, and the separate student challenge route.
- `vite.config.js` provides the local-network shared-state API used by the iPad view.

The Progress view includes per-question timing, session timing charts, selectable session history, and full JSON export/import. Import replaces the current settings, children, and progress after confirmation.

The shared API is intended for a trusted home network. This prototype does not include sign-in or cloud hosting.

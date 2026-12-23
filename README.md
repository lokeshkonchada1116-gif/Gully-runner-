# LOKI EXPLAINS course website

Runs on Cloudflare Workers. This branch has nothing to do with the game on the main branch.

- `public/`: the website and the admin page
- `worker/`: the server. One Durable Object holds the database and the uploaded videos.
- `src/scene.js`: source of the 3D scene that is bundled into `public/scene.js`

Deploy: `npm install && npm run deploy`

No keys or passwords are kept here. The owner enters them on the admin page.

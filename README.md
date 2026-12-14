# NoteEasy

## Run locally

Run `npm start` and open `http://localhost:4173`. When the server API is
unavailable, accounts and notes are stored in the browser's local storage.

## Deploy to Vercel

Import this repository into Vercel and deploy from the `main` branch. The
`vercel.json` configuration explicitly serves `index.html`, `styles.css`,
`app.js`, and `supabase-config.js` as static files. `server.js` is only used
for local development and is not deployed as a Vercel function.

The frontend uses Supabase for authentication, note records, and image storage.
Configure the Supabase `notes` table, private `note-images` bucket, and access
policies before using uploads. The Supabase publishable key is used in the
browser; never put a Supabase secret or service-role key in frontend code.

GitHub Pages is also configured to deploy the static app from `main`.
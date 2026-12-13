# NoteEasy

## Run locally

Run `npm start` and open `http://localhost:4173`. When the server API is
unavailable, accounts and notes are stored in the browser's local storage.

## Deploy for free

The GitHub Pages workflow deploys the static app from the `main` branch.
Static hosting uses browser-local storage; notes are not synced between
browsers or devices. This demo's authentication is browser-side only and is
not suitable for private or sensitive notes. The workflow excludes `notes.json`
and server files from the public site.
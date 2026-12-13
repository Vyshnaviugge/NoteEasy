# NoteEasy

## Deploy on Render

Create a Render Blueprint from this repository and deploy `render.yaml`. The
service uses a persistent disk at `/var/data`, separate from the sample
`notes.json` in the repository. The web service and disk require a paid Render
plan.

NoteEasy currently stores all server-side notes in one shared collection.
Authentication is browser-side only, so this deployment is suitable for a
shared demo, not private or sensitive notes.
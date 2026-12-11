# My Personal Cloud

Personal photo library built with React, Vite, and Astryx. The React application lives in `react-app/` and uses the existing Supabase project and database. The original HTML/CSS/JavaScript files remain in the repository; the Pages workflow deploys the React build, not the legacy root pages.

## Application structure

- `react-app/` — React application with six HTML entry points.
- `react-app/dist/` — generated production build; do not edit or commit it.
- `.github/workflows/deploy-pages.yml` — manual GitHub Pages build and deployment workflow.
- `database/schema.sql` — existing database setup reference. Do not rerun it against a production database.
- Root HTML/CSS/JS files — preserved legacy source.

## Local development

```powershell
cd react-app
Copy-Item .env.example .env.local
npm ci
npm run dev
```

Set `VITE_SUPABASE_URL` and `VITE_SUPABASE_ANON_KEY` in `react-app/.env.local`. Use only the anon/publishable key in the browser app. Never put a `service_role` key in a `VITE_` variable or commit local environment files.

For a production build:

```powershell
npm run build
npx astryx doctor --built dist
```

## Supabase

The React app connects to the existing Supabase project and database. Do not change the production schema or access policies as part of a frontend deployment. If setting up a separate new project, review `database/schema.sql` and the existing security policies before applying any SQL. Configure the Supabase Auth site and redirect URLs to match the deployed Pages URL.

## GitHub Pages deployment

1. In repository **Settings → Pages**, set the source to **GitHub Actions**. Do not select **Deploy from a branch** or the repository root.
2. Add repository variables named `VITE_SUPABASE_URL` and `VITE_SUPABASE_ANON_KEY`. The anon key is public client configuration; do not add a service-role key.
3. From the Actions tab, manually run **Deploy React app to GitHub Pages** on `main`.

The workflow installs and checks the app, builds `react-app/dist`, then uploads that directory as the Pages artifact. Deployment runs only for `main`. Vite uses a relative base path so the existing multi-page URLs and assets work under a GitHub Pages project path.

Before staging files, inspect `git status --short` and stage only the intended changes. Do not use `git add .`; it can include unrelated legacy changes or local files.

## Security notes

- Admin access and data operations rely on the existing Supabase Auth, RLS, and Storage policies.
- A public Storage bucket does not make an object's URL private. Do not treat an unlisted URL as access control.
- Never commit `.env.local`, credentials, personal data, or a `service_role` key.

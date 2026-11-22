---
name: CASH BACK hosting decision
description: Netlify is the user's final host, including the backend; Render was deleted.
---

Use Netlify for both the frontend and backend, while retaining Neon for account and financial data.

**Why:** The user explicitly stated they deleted the Render server and will rely on Netlify as the final host.

**How to apply:** Do not restore a Render API proxy or require a running Render service for the current deployment. Keep production data intact, and distinguish code deployment from adding the existing Neon connection in Netlify's server-side environment.

Verify the packaged serverless function itself, not only a successful frontend build.

**Why:** Netlify's dependency tracing left bare workspace imports pointing to uncompiled TypeScript during verification, even though bundling reported success. Explicit prebundling resolved that failure.

**How to apply:** Retain server-side workspace prebundling and run the function-packaging regression checks when changing hosting or workspace dependencies.

# Dash Intelligence frontend

The React app opens with email sign-in and works with Supabase's default sign-in link or a custom template that sends a numeric code. Dash Chat and Company Analytics use synthetic Nexora data. The master admin also gets Management access for executive accounts, company chat review, and audit events.

```powershell
cd frontend
npm install
npm run dev
```

Open the URL printed by Vite. Run `npm run build` to create a production build. No secrets belong in this frontend.

Start FastAPI on `127.0.0.1:8000` in a separate terminal. Vite proxies `/api/v1` on port 5173 to FastAPI so the session cookie stays on the app's origin. Complete the [Supabase management setup](../supabase/SUPABASE_SETUP_GUIDE.md#activate-management-access) before signing in.

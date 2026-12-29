# Supabase setup for Dash Intelligence

This project uses Supabase as hosted PostgreSQL, authentication, and pgvector storage. No Docker is required.

1. Create a Supabase project in the dashboard.
2. Go to **Database → Extensions** and enable `vector`.
3. Go to **SQL Editor**, open `../db/init/01_schema.sql`, and run it once.
4. Import the Nexora CSV files from `../demo_data/csv/` in this order:

   ```text
   companies → employees → products → customers → subscriptions
   → orders → order_items → expenses → campaigns → sales_targets
   ```

5. Copy the **Project URL**, **publishable key** (or legacy anon key), and the database connection string into `backend/.env`. Set `SUPABASE_SERVICE_ROLE_KEY` to a backend-only secret or legacy service role key so the master admin can provision new Auth users.

The schema creates `document_chunks.embedding` as `extensions.vector(384)`. This is where embeddings from `BAAI/bge-small-en-v1.5` will be stored after PDF ingestion. The HNSW index supports cosine-similarity retrieval.

## Activate management access

1. In the SQL Editor, apply [conversations.sql](../backend/sql/conversations.sql) if needed, then [management_access.sql](../backend/sql/management_access.sql). The latter keeps workspace tables behind FastAPI and adds memberships and audit events.
2. In **Authentication → Users**, create or locate the intended master account with a confirmed email. For an operator-created master account, use the mailbox you control and keep any setup password out of the app. Copy [bootstrap_master.example.sql](../backend/sql/bootstrap_master.example.sql) to `bootstrap_master.sql`, replace the example email in the copy, and run it in the SQL Editor. Keep the customized copy out of Git. Each workspace has one master admin.
3. In Supabase Auth, keep the Email provider enabled and turn off public signups. Leave the default **Magic Link** template in place. In **Authentication → URL Configuration → Redirect URLs**, add the callback for the exact address you open in the browser. For local development use `http://localhost:5173/api/v1/auth/callback`, or `http://127.0.0.1:5173/api/v1/auth/callback` if you open Dash at that address. [Supabase redirect URLs](https://supabase.com/docs/guides/auth/redirect-urls)
4. The built-in service sends up to two auth emails per hour across the project and delivers to Supabase project team addresses. To raise the limit or deliver to other addresses, configure custom SMTP under **Authentication → Emails → SMTP Settings**. Enable it with your provider's credentials and sender address, then check **Authentication → Rate Limits**. The dashboard starts custom SMTP at 30 auth emails per hour. A template that displays `{{ .Token }}` also works via **Enter a code instead** in Dash. [Supabase SMTP guide](https://supabase.com/docs/guides/auth/auth-smtp)
5. Restart FastAPI and Vite. Request a fresh sign-in email from Dash and open the link in the same browser that requested it. Sign in as the master and open **Management access** to grant an executive access. Revoking access blocks subsequent protected requests even if their existing sign-in has time remaining.

Executives can access Nexora data and their own conversations. The master can also review signed-in users' company history, manage executive access, and view audit events. Legacy chats created before sign-in have no owner and stay outside the management workspace.

In **Management access → Chat history**, each saved conversation shows its owner and email. Dash uses the display name from Supabase Auth when present and uses the email as the fallback. To review one account, open **Members** and choose **View chats** next to that person.

To verify the setup, sign in with a separate executive account, create a chat, and check that the master can review it while the executive cannot open Management access. Then revoke the executive and confirm a new protected request is denied.

## Enable demo guest access

1. On the Supabase project containing the synthetic Nexora data, apply [demo_guests.sql](../backend/sql/demo_guests.sql) after the management migration.
2. Set `DEMO_GUEST_ACCESS_ENABLED=true` in the backend environment and restart or redeploy FastAPI. On Render, set it under **Environment**. Keep the existing backend-only Supabase Auth credentials and keep public signups disabled.
3. Deploy the frontend with the updated sign-in screen. From a signed-out browser, choose **Open demo instance** and ask a question. Sign in as the master in a separate browser session and open **Management access → Chat history** to review the conversation under **Demo Master 1** or the next assigned number.

Demo guests have the executive role and their own saved chats. The backend provisions a temporary sign-in without sending email. Dash limits new demo sessions to 20 starts per hour across the workspace and each demo guest to ten question submissions. The master can revoke a guest's access and review saved chats after the guest signs out. Using the button again after signing out starts a new guest session.

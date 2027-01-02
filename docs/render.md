# Alexa MD on Render

[Deploy to Render](https://render.com/deploy?repo=https://github.com/shefin-franklin/alexa-md)

## New installation

1. Sign in to Render and follow the link above. Alternatively, select **New → Blueprint** and connect `shefin-franklin/alexa-md` on `main`. Render looks for [render.yaml](../render.yaml) at the repository root.
2. Review the proposed web service and Postgres database in Oregon. Both request the free plan. Check availability and any quoted charges in your workspace before deploying. Choose **Deploy Blueprint** or **Apply**.
3. Open the web service's **Logs** on a computer. On your phone, open **WhatsApp → Linked devices → Link a device** and scan your own current QR code. Only people you trust should have access to these logs. Never share the QR code, database URL or pairing codes.
4. Open `/health` on your service URL. An `OK` response verifies the web server. Check `/status` for a connected session and send `.ping` from the linked account to verify WhatsApp.

If the logs wrap the QR code, open the web service's **Environment** settings. Set `SESSION=pair:main` and add `PAIRING_NUMBER` with your own number including the country code, digits only. Save and redeploy. Choose **Link with phone number instead** in WhatsApp and enter the code from your service logs. Keeping the name `main` preserves the same session.

## What Render configures

Render checks out the selected repository and builds its [Dockerfile](../Dockerfile). The service starts one Node process with `node index.js`. Render manages the process and provides `PORT`. The Blueprint creates `alexa-md-db` and passes its internal connection string to `DATABASE_URL`. External database access is disabled. No database password belongs in Git.

Render deploys commits to `main`. The bot's own updater is disabled. `RENDER_API_KEY` is only used for bot-initiated redeploys. Private services and media downloads stay off. The bot runs in private mode.

## Existing installation

A new database starts empty. To keep an existing account, back up the database, keep its `DATABASE_URL` and preserve the exact `SESSION` names in your existing service. Do not apply the fresh-install defaults over an existing session list. The bot can remove sessions no longer listed. Stop the old instance before running a replacement against the same database.

## Limits

Free web services can sleep when idle, interrupting the WhatsApp connection. Free Postgres databases expire. For long-term service, check [Render's free plan limits](https://render.com/docs/free), back up the database and choose persistent hosting before expiry. This bot uses an unofficial WhatsApp client.

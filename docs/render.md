# Alexa MD on Render

[Deploy to Render](https://render.com/deploy?repo=https://github.com/shefin-franklin/alexa-md)

## New installation

1. Sign in to Render and follow the link above. Alternatively, select **New → Blueprint** and connect `shefin-franklin/alexa-md` on `main`. Render looks for [render.yaml](../render.yaml) at the repository root.
2. Review the proposed web service and Postgres database in Oregon. Both request the free plan. Check availability and any quoted charges in your workspace before deploying. Choose **Deploy Blueprint** or **Apply**.
3. With `SESSION=qr:main`, wait for the deployment to go live. On your computer, open the web service's **Logs** and find the latest **private QR access key** for `local-main`.
4. Open your own HTTPS service URL with `/qr` appended, for example `https://your-service.onrender.com/qr`. Paste only the key into the page and select **Show QR code**. On your phone, open **WhatsApp → Linked devices → Link a device** and scan the image. It refreshes automatically. Never share your logs, QR image, access key, database URL or pairing codes.
5. Open `/health` on your service URL. An `OK` response verifies the web server. Check `/status` for a connected session and send `.ping` from the linked account to verify WhatsApp.

Render adds spacing between log lines, so scanning a terminal QR there is unreliable. The page displays a PNG. The key only works while that connection is waiting to pair. If the service reconnects, use the newest key in Logs. If the service still prints a text QR, deploy the latest commit from `main` and wait until it is live. No additional environment variables are required on Render.

To pair without scanning, open the web service's **Environment** settings. Set `SESSION=pair:main` and add `PAIRING_NUMBER` with your own number including the country code, digits only. Save and redeploy. Choose **Link with phone number instead** in WhatsApp and enter the code from your service logs. Keeping the name `main` preserves the same session.

## What Render configures

Render checks out the selected repository and builds its [Dockerfile](../Dockerfile). The service starts one Node process with `node index.js`. Render manages the process and provides `PORT`. The Blueprint creates `alexa-md-db` and passes its internal connection string to `DATABASE_URL`. External database access is disabled. No database password belongs in Git.

Render deploys commits to `main`. The bot's own updater is disabled. `RENDER_API_KEY` is only used for bot-initiated redeploys. Service and media commands load in private mode. Some commands require [provider settings](../services.md).

## Optional dashboard and assistant

In the web service’s **Environment** settings, add `ADMIN_HTTP_TOKEN` as a secret with at least 32 random characters. Generate one locally with `openssl rand -hex 32`. Redeploy, visit `https://your-service.onrender.com/admin` and enter it in the sign-in form. Keep the token out of the URL. It grants control over all hosted accounts. Removing it and redeploying disables the dashboard. The QR page uses its own temporary key.

For the assistant, set `AGENT_API_KEY` and review the [provider and privacy settings](x-asena.md#assistant). You can use either feature independently. Neither requires replacing your session or database.

## Existing installation

If commands such as `.sticker`, `.tts` or `.services` are missing, check **Environment** on your existing service. Set both `ENABLE_PRIVATE_SERVICES=true` and `ENABLE_MEDIA_DOWNLOADS=true` and deploy the latest commit. Keep `SESSION` and `DATABASE_URL` unchanged. Confirm with `.list` and `.services` from the host account.

The [optional call engine](features.md#optional-call-engine) requires a new Docker build with `INSTALL_CALL_MEDIA=true`. Leave it unset for the standard image.

A new database starts empty. To keep an existing account, back up the database, keep its `DATABASE_URL` and preserve the exact `SESSION` names in your existing service. Do not apply the fresh-install defaults over an existing session list. The bot can remove sessions no longer listed. Stop the old instance before running a replacement against the same database.

## Limits

Free web services can sleep when idle, interrupting the WhatsApp connection. Free Postgres databases expire. For long-term service, check [Render's free plan limits](https://render.com/docs/free), back up the database and choose persistent hosting before expiry. This bot uses an unofficial WhatsApp client.

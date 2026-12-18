# Accounts and administrator access

## Administrator enrollment

Create a private configuration directory outside the project with permissions `0700`. Use the same service account that runs Kp Books. Run this command.

```sh
node backend/enroll-admin.js /absolute/private/admins.json bookstore-admin
```

The command generates a strong password and a six-digit TOTP authenticator enrollment. It writes those details into a separate, private `0600` enrollment file and prints its path. Configure an authenticator with the enrollment secret or provisioning URI and save the password securely. Keep the administrator configuration file protected. Once enrollment is complete, securely remove the separate enrollment file. Set `KP_ADMIN_CONFIG_FILE=/absolute/private/admins.json` before starting the service. Administrators use their individually enrolled credentials.

To enroll a restricted administrator, pass comma-separated permissions as the third argument. Available roles are `catalog`, `finance`, `readers`, and `settings`. Public startup requires a configured administrator. Administrators authenticate with the password and current TOTP code. Administrator sessions expire after 15 minutes of inactivity, with an absolute eight-hour limit. Sensitive mutations require recent password and TOTP confirmation. Authenticator codes already accepted cannot be replayed. Restart the application after changing the administrator configuration. The recorded fingerprint prevents reuse of sessions when credentials or permissions change.

## Reader email delivery

Public hosting requires `KP_MAIL_FROM` and `KP_MAIL_SENDMAIL`, the absolute path to a trusted sendmail-compatible program. Configure that program or its local mail transport to deliver mail from your verified sending address. The program is invoked without a shell. The supplied recipient and authentication link are validated by the app.

For local development on loopback only, set `KP_LOCAL_MAIL_OUTBOX=1` to save verification and recovery emails privately in the `mail-outbox` directory alongside the data file. These files contain one-use links and require private storage. Do not configure this environment variable in public mode or commit any outbox content.

Public reader registration sends a one-use verification link. The recipient chooses the password after demonstrating email ownership. Verification tokens expire after 24 hours, password-reset tokens after 30 minutes, and tokens are stored as cryptographic hashes. Existing readers retain access to previously purchased books; email confirmation is required before financial operations. Password changes and account suspension revoke previous reader sessions. Password hashes are automatically upgraded on login for legacy accounts.

Authentication endpoints and the global API are rate-limited. Authentication and privileged events are recorded in the private application audit journal. Configure a trusted loopback reverse proxy with the exact HTTPS host, overwriting the `X-Real-IP` and `X-Forwarded-Proto` headers. Public cookies use the `__Host-` prefix and `Secure`, `HttpOnly`, and `SameSite=Lax` attributes.

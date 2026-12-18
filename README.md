# Kp Books

Kp Books is a digital bookstore with a React frontend, Node.js API, protected
page images, and a persistent catalog.

## Runtime and build

Use the current patched Node.js LTS release. The project's `.node-version`
pins 22.24.0. Install from the checked-in lockfiles and check both dependency
trees before deploying.

```sh
npm ci --prefix backend
npm ci --prefix frontend
npm audit --prefix backend --audit-level=moderate
npm audit --prefix frontend --audit-level=moderate
npm run typecheck --prefix frontend
npm run build --prefix frontend
```

For the local installation, use the private-data launcher.

```sh
sh backend/local.sh
```

It uses the existing private Kp Books data under the user's local application
data directory, or the explicit `KP_BOOKS_DATA_DIR`. Administrator enrollment
and local verification emails use private files. See the
[account setup guide](backend/AUTHENTICATION.md).

## Production hosting

Use a Linux service account dedicated to Kp Books with `flock` and an HTTPS
reverse proxy on the same host. Deploy `server.js`, the backend code and the
built `frontend/dist` from the checked-in sources. Keep the application's live
data, configuration, backups and keys outside the source repository and public
frontend directory. `backend/data/seed.json` is an empty, shareable catalog.

Restore a verified encrypted backup to a new private directory on the host.
For a fresh empty installation, create a new directory with `node backend/init-data.js`
and an absolute target path. Existing catalog directories must be preserved.
Public startup checks private storage ownership and permissions, media paths,
patched Node.js version, administrator configuration, mail delivery configuration
and a single-server filesystem lock.

Enroll each administrator separately using `backend/enroll-admin.js`. The
command creates a private enrollment file containing the initial password and
authenticator setup. Assign only the permissions each person needs. Public
administrator login always requires MFA. Sensitive mutations require recent
identity confirmation and retain individual actor IDs in their audit records.
The [account setup guide](backend/AUTHENTICATION.md) covers enrollment and mail.

Set these values in the service's protected environment.

| Variable | Example or requirement |
| --- | --- |
| `NODE_ENV` | `production` |
| `HOST` | `127.0.0.1` |
| `PORT` | `4175` |
| `KP_PUBLIC_ORIGIN` | `https://books.example.com` |
| `KP_TRUSTED_PROXY_IP` | `127.0.0.1` |
| `KP_BOOKS_DATA_DIR` | `/var/lib/kp-books` (private, service-owned) |
| `KP_ADMIN_CONFIG_FILE` | Absolute private enrollment configuration path |
| `KP_MAIL_FROM` | Verified sender email address |
| `KP_MAIL_SENDMAIL` | Absolute path to a trusted configured sendmail-compatible program |
| `KP_BACKUP_KEY_FILE` | Absolute path to a private backup encryption key outside the data and backup directories |
| `KP_BACKUP_DIR` | Private directory for encrypted backup files |

Start the production service through its lock-holding launcher.

```sh
sh backend/serve.sh
```

Use a process manager to restart the service, expose only the HTTPS proxy and
restrict the Node port to loopback. The following example uses Caddy with a
hostname backed by your real DNS and HTTPS certificate.

```caddyfile
books.example.com {
    encode zstd gzip
    reverse_proxy 127.0.0.1:4175 {
        header_up X-Real-IP {remote_host}
        header_up X-Forwarded-Proto https
    }
}
```

The application validates the proxy peer, host, HTTPS forwarding and POST origin.
It sends security headers, binds private requests to the current login session,
and limits admission by request class, network address, account and concurrent
work. Configure independent edge traffic limits and health monitoring as well.

The catalog uses a transactional SQLite database with cached immutable reads,
write-ahead logging, conflict-checked updates to changed catalog sections, and
a private append-only audit journal. On first startup it imports the existing
JSON catalog without removing the original. Encrypted backups export the latest
committed catalog. Use one server with one persistent data directory for this
deployment model.

## Encrypted backups and recovery

Create the backup key in a private directory, keep it separate from the backups,
and maintain a protected independent copy. Generate it once for this backup set.

```sh
node backend/backup.js keygen /absolute/private-keys/backup.key
```

With `KP_BOOKS_DATA_DIR`, `KP_BACKUP_KEY_FILE` and `KP_BACKUP_DIR` configured,
run the daily backup and disposable recovery test.

```sh
node backend/backup-check.js
```

The `deploy/kp-books-backup.service` and `deploy/kp-books-backup.timer` systemd
templates run that command daily with the protected service environment. Adapt
the service account, installation directory, Node.js PATH and environment-file
path to the host, install the units and enable `kp-books-backup.timer`.
Monitor failures and disk usage, and keep an
off-host copy of the encrypted backups and a separate protected copy of the key.
Every archive has authenticated encryption and a SHA-256 entry manifest. The
recovery test restores into a disposable directory and checks the archive and
catalog media. Existing backups are retained.

To verify or restore a particular backup, set `KP_BACKUP_KEY_FILE` and run the
appropriate command.

```sh
node backend/backup.js verify /private-backups/example.kpb
node backend/backup.js restore /private-backups/example.kpb /new/private-data-dir
```

Point `KP_BOOKS_DATA_DIR` to the verified restored directory only after reviewing
it. Restores start fresh sessions and invalidate outstanding email verification
and password-reset links. Retain the previous data directory and encryption key.
Older private backup folders remain available for recovery.

## Manual payments

Configure the merchant's real public transfer instructions in admin Settings.
Readers verify their email before opening new purchases. New orders retain the
price, page terms and edition agreed at purchase. Existing pending orders and
reader history are preserved. Material pricing and PDF changes are blocked while
an edition has open orders or credited readers. Create a separate book record
for a new edition and keep prior purchasers' access available.

The finance administrator confirms the exact received amount and unique external
transaction reference. Full refunds are recorded after the actual money has
been returned through the payment provider. Access grants have idempotency keys,
separate credit totals and individual financial audit records. Configure MFA,
verify transfers independently against the merchant's payment records, and keep
those supporting records with the financial ledger.

## Release and data privacy

Commit the source, manifests, lockfiles and safe seed for release. Live reader
records, credentials, sessions, backups and keys are private operational data.
They are ignored by Git and belong in protected storage. Review any historical
commits containing earlier catalog records before making the repository public.

For testing account, financial or catalog changes, use a disposable data
directory or a verified restore. Test the public HTTPS endpoint and host firewall
before launching.

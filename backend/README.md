# Backend

`api.js` is the API entry point. Production requires patched Node.js, a private
data directory, an HTTPS proxy, administrator MFA, a configured mail transport
and the filesystem-lock launcher.

- `accounts.js`, `passwords.js`, `admin-config.js`, `sessions.js` and `auth-mail.js`
  manage reader verification and recovery, individual administrators, MFA and sessions.
- `security.js`, `http.js` and `request-limits.js` validate requests and limit abuse.
- `catalog.js`, `orders.js` and `admin-api.js` enforce book access, immutable sale
  terms, manual settlement, refunds, grants and permission checks.
- `store.js` manages the transactional SQLite catalog, cached reads and the private audit journal. The original JSON catalog is retained as the migration source.
- `media.js` validates and re-encodes uploaded images, serves protected book pages
  with server-generated pseudonymous watermarks and bounds media workloads.
- `backup.js` and `backup-check.js` create encrypted, authenticated snapshots and
  verify disposable restores.

See the [hosting guide](../README.md) and
[authentication guide](AUTHENTICATION.md).

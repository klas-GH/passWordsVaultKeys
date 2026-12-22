# VaultKey - Security

**Status: beta, not independently audited.** The design below uses standard browser cryptography and has been
reviewed by its author (with the automated tests listed here), but no outside security professional has audited it.
Use it for low-risk accounts, keep an encrypted **Backup vault** file in a safe place, and do not treat it as a
replacement for an audited password manager for critical accounts.

## Design

| Topic | What VaultKey does |
|---|---|
| Key derivation | PBKDF2-HMAC-SHA256, 600,000 iterations (OWASP's current minimum for PBKDF2-HMAC-SHA256). Vaults written before v1.8.0 used 100,000 and are upgraded on the next save. |
| Salt | 16 random bytes (`crypto.getRandomValues`), **new on every save** |
| Cipher | AES-256-GCM through the Web Crypto API |
| IV / nonce | 12 random bytes, **new on every save** (the key changes with every salt, so a nonce is never reused with a key) |
| Authentication | GCM authentication tag. A wrong password, a flipped bit or a damaged file fails to decrypt; nothing is deleted when that happens |
| File format | JSON: `version`, `iterations`, `salt`, `iv`, `ciphertext` (hex). The iteration count must be between 100,000 and 10,000,000 or the file is refused |
| Where data lives | IndexedDB (`VaultKeyDB`) holds only the encrypted blob. `localStorage` holds the theme choice and the date of the last backup. No cookies |
| Random numbers | `crypto.getRandomValues` with rejection sampling (no modulo bias) and a Fisher-Yates shuffle. Never `Math.random` |
| Passphrases | EFF large wordlist (7,776 words, about 12.9 bits per word), chosen uniformly |
| Network | None. `connect-src 'none'` in the Content-Security-Policy; no analytics, no error reporting, no fonts or scripts from other sites. The browser test suite fails if any request goes to another origin |
| Page protection | Strict CSP (`script-src 'self'`, no inline scripts or styles); all user data is inserted with `textContent`; links accept only http/https and use `rel="noopener noreferrer"`; the app refuses to run inside a frame |
| Dependencies | No runtime dependencies. Test tools (Vitest, jsdom, Playwright) are development-only |
| Locking | Auto-lock after 10 minutes without a click, tap or key press, and a Lock button. Locking clears the decrypted accounts and the vault password from the app's variables, empties the forms, and closes any open plain-text export view |
| Clipboard | Copied passwords are cleared after 30 seconds, but only if the browser allows reading the clipboard and nothing newer was copied |

## What VaultKey does **not** protect against

- **Your vault password is the protection.** Someone who gets a copy of your browser storage or a backup file can
  guess passwords offline; PBKDF2 makes each guess slow but cannot make a weak password strong. Browsers do not
  offer Argon2, so PBKDF2 is the strongest option available. The 3-attempts lockout only slows guesses made through
  the app itself. Use 5 or more random words (Generator -> Passphrase) or a long random password.
- **Malware, keyloggers and malicious browser extensions** on your device can read what you type and what is on the
  screen while the vault is unlocked.
- **An unlocked session.** Anyone using your unlocked browser can see your accounts until it locks.
- **Memory.** JavaScript cannot erase strings, so decrypted data and the vault password stay in memory until the
  browser frees them, even after locking.
- **Plain-text exports.** TXT, PDF and CSV exports contain readable passwords (you get a warning first). Printing to
  PDF may leave copies in print queues or downloads. Delete export files after use.
- **Clipboard history tools** (for example Windows clipboard history or clipboard managers) may keep copied passwords.
- **Losing the data.** If the browser clears its storage and you have no backup, the vault is gone. There is no
  server and no recovery. A backup file is encrypted with the vault password that was current when it was made.
- **File size.** The size of the encrypted file reveals roughly how much is stored in it.
- **Trust in the hosting.** When used from GitHub Pages, the code you run is whatever the repository publishes. If the
  GitHub account or repository were compromised, a malicious version could be delivered. The maintainer should use
  two-factor authentication and protect the `main` branch. For high-stakes use, download a release and run it locally.

## Self-review notes (v2.1.1 - v2.1.2)

| # | Finding | Severity | Status |
|---|---|---|---|
| 1 | The iteration count read from a vault file had no limits (a crafted file could freeze the browser) | Low | Fixed: range 100,000 - 10,000,000, also checked before restoring a backup |
| 2 | The "old first-save bug" recovery (decrypt with a fixed text) was attempted on every failed unlock | Low | Fixed: only for vault files without an iteration count (written before v1.8.0) |
| 3 | A plain-text export view stayed on screen if auto-lock fired while it was open | Low | Fixed: locking removes it |
| 4 | Clickjacking: GitHub Pages cannot send `frame-ancestors`, and a meta CSP cannot set it | Low | Mitigated: the app does not run inside a frame (tested in a real browser) |
| 5 | Vault password only needed 12 characters ("aaaaaaaaaaaa" was accepted) | Medium | Improved: at least 6 different characters, and the prompt recommends a passphrase |
| 6 | Lockout counter lives in the page, so reloading resets it | Info | Accepted: offline guessing is not limited by it either; documented above |
| 7 | Clipboard clearing is best-effort | Info | Accepted: documented |
| 8 | Decrypted data and the vault password cannot be wiped from JavaScript memory | Info | Accepted: documented |
| 9 | Exports are plain text | Info | Accepted: warning before export, documented |
| 10 | Code delivery depends on the hosting account | Medium | Documented; recommend 2FA and branch protection |
| 11 | If the browser's storage could not be read (for example some private-browsing modes), the app behaved as if the vault were empty, and a later save could have overwritten an existing vault | Medium | Fixed in v2.1.2: the app says so once and refuses to save or unlock until storage can be read (tested in a real browser) |

Checked and found sound: fresh salt and IV on every save (tested), tampering detected by GCM (tested in a real browser),
no network requests (tested in Chromium, Firefox and WebKit), no use of `innerHTML` with data, links restricted to
http/https, strict CSP, no `Math.random`, random integers drawn by rejection sampling (the tests check for gross bias; rejection sampling is what prevents the subtle kind), no runtime dependencies.

## Tests that support these claims

`npm test` (unit tests, including real tamper and randomness checks) and `npm run e2e` (real Chromium, Firefox and
WebKit: encryption format, no readable data in storage, tampered vault refused, fresh salt and IV per save, backup and
restore of damaged files, lockout, auto-lock, offline use, no requests to other sites, framing refused).

## Reporting a vulnerability

Please report security problems **privately**: use the repository's **Security -> Report a vulnerability** page on
GitHub (private vulnerability reporting). If that is not available, open an issue that says you have a security
report, without technical details, and the maintainer will arrange a private channel. Please do not publish details
before there has been a chance to fix the problem.

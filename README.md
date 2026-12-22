# VaultKey — Secure Password Generator & Encrypted Vault

**v2.1.2** · Client-side only · No server · No tracking

> **Beta - not independently audited.** Use it for low-risk accounts, keep a **Backup vault** file somewhere safe, and read [SECURITY.md](SECURITY.md) for the design and its limits.

VaultKey is a fully client-side password generator and account organizer. It runs entirely in your browser — nothing is ever transmitted, stored on a server, or visible to anyone but you.

---

## ⚡ Features

### Password Generator
- Cryptographically secure random generation via the Web Crypto API (`crypto.getRandomValues`).
- Rejection sampling — no `Math.random()`, no modulo bias.
- Fisher-Yates secure shuffle.
- Configurable length (12–32) and per-category minimums (lowercase, uppercase, digits, symbols).
- **Entropy-based strength rating** (bits, tiered from WEAK → EXCELLENT).
- Show/hide password toggle.
- One-click copy (secure context: HTTPS or localhost).
- Copied passwords are cleared from the clipboard after 30 seconds when clipboard read permission is available; newer clipboard contents are never intentionally overwritten.

### Import / export
- **Import CSV**: reads Chrome, Bitwarden, 1Password, LastPass or generic headers (name/title, url/login_uri, username, password, notes). Duplicates (same name + username + URL) are skipped, rows with a username/password over the length limit are skipped rather than truncated, and you confirm the count before anything is saved. Limits: 2 MB, 5,000 rows.
- **Export** as TXT, PDF or CSV. All three are plain text, so a confirmation appears first. For an encrypted copy use **Backup vault**.
- CSV export prefixes name/URL/username/notes cells that start with `= + - @` with an apostrophe so spreadsheets do not run them as formulas; import removes that apostrophe again. Passwords are written exactly as stored.

### Appearance
Settings → Appearance: dark (default), light or match system. Only this choice and the date of your last backup are kept in `localStorage` (neither is secret).

### Passphrase mode
- Switch **Generator → Passphrase** to build passphrases from the bundled EFF large wordlist (7,776 words, ~12.9 bits per word), 4–10 words.
- Options (Settings tab): separator, capitalize each word, append a number (0–99).
- The wordlist is © EFF, licensed CC BY 3.0 US (see header of `wordlist.js`).

### Account Organizer
- Save account names, usernames/emails, passwords, an optional website URL (http/https only) and notes.
- **Change vault password** re-encrypts the vault with a new password (older backups keep the old password).
- Edit and delete saved accounts.
- Search accounts by name or username.
- Copy a saved account password from the account list.
- Manually lock the vault and automatically lock it after 10 minutes of inactivity; a banner with an **Unlock vault** button shows when locked.
- **Delete vault…** (Danger zone) deletes a vault whose password is lost (typed `DELETE` confirmation).
- Download an encrypted vault backup and restore it from a VaultKey JSON backup. The tools header shows a **Backup due** badge when you have accounts and no backup in the last 30 days (only the date of the last backup is remembered).
- Export the account list as TXT, PDF or CSV (plain text, with a warning first).
- **Delete all accounts** (Danger zone) empties the vault but keeps it.

### Encrypted Vault (AES-256)
- Accounts are encrypted at rest with **AES-256-GCM** (key derived via PBKDF2-SHA256, 600,000 iterations).
- Vault data is stored in **IndexedDB** (`VaultKeyDB`).
- A vault password protects all stored accounts, usernames, and passwords. Password entry is masked; the first save creates a confirmed vault password, while later saves unlock the existing vault. Vaults affected by the earlier first-save bug are recovered and re-encrypted during unlock. Vaults automatically lock after 10 minutes without interaction.
- Direct/automatic encryption — no option buttons; the vault password is prompted when needed.

### Saving a generated password (Generator page)
Click **Save to encrypted vault** under the generated password to store it as an account (you are asked for a name and username). The password is stored with the account, encrypted in the vault. Regenerating or changing settings never triggers a save. To keep an entry without a password, add it in the Accounts tab and leave the password empty.

**Export note:** TXT/PDF/CSV exports are plain text and include saved passwords, so a warning appears first. Entries without a password show `(not saved)`.

---

## 🔒 Privacy & Security

- Passwords are generated **locally** in your browser.
- Nothing is transmitted over the network.
- Account names, usernames, and passwords are **encrypted at rest** in IndexedDB.
- No password history is maintained.
- No user accounts, no registration, no telemetry.

**Important:** Because all data is client-side, clearing your browser data (or IndexedDB) will permanently delete your saved accounts. There is no server-side recovery. Use **Backup vault** (Accounts → Import, export & vault tools) to keep an encrypted copy. TXT/PDF/CSV exports are plain text.

---

## 🔐 Security design (summary)

| | |
|---|---|
| Key derivation | PBKDF2-HMAC-SHA256, **600,000 iterations** (OWASP's current minimum for this algorithm), new random 16-byte salt on every save |
| Encryption | **AES-256-GCM** (Web Crypto API), new random 12-byte IV on every save; GCM authenticates, so a wrong password or a modified file fails to open |
| Stored data | Only the encrypted vault (IndexedDB), the theme choice and the date of the last backup |
| Network | None. The page's Content-Security-Policy blocks all outside connections; the browser test suite checks that no other website is contacted |
| Dependencies | No runtime libraries, only the browser's built-in Web Crypto |

What it does **not** protect against, and how to report a problem, is in [SECURITY.md](SECURITY.md).

---

## 🚀 Quick Start

1. Open `index.html` in a modern browser (use `http://localhost` or HTTPS for clipboard access).
2. **Generate** a password: set length and character requirements, then click Generate.
3. **(Optional)** Click **Save to encrypted vault** under the password — you'll be prompted to name the account. The first save also asks you to create a vault password; later saves ask you to unlock the existing vault.
4. **Copy** the password with the Copy button.
5. **Save accounts** manually via the Accounts panel (name, username/email, optional password).
6. **Back up** the vault (encrypted) or **export** a plain-text TXT/PDF/CSV from Accounts → Import, export & vault tools.
7. Open the **Quick Guide** (`?` button, top right) for an in-app walkthrough.

---

## 🗂️ Project layout

Scripts are plain (non-module) files that share one global scope and load in this order from `index.html`: `wordlist.js`, `core.js` (config, state, DOM lookup), `dialogs.js`, `vault.js` (encryption, IndexedDB, lock/unlock), `generator.js`, `accounts.js` (accounts, exports, backup), `csv.js`, `theme.js`, `app.js` (start-up). `service-worker.js` caches the same list.

---

## 🛠️ Technical Details

| Component | Technology |
|-----------|------------|
| RNG | Web Crypto API `crypto.getRandomValues` |
| Encryption | AES-256-GCM + PBKDF2-SHA256 (600,000 iterations) |
| Storage | IndexedDB (`VaultKeyDB`), persistent storage requested after the first save |
| Strength | Entropy bits = `length × log2(pool size)` |
| PWA | Service worker + Web App Manifest |
| Tests | Vitest + jsdom |

### Entropy Rating Tiers
| Bits | Rating |
|------|--------|
| < 40 | WEAK |
| 40–59 | FAIR |
| 60–79 | GOOD |
| 80–119 | STRONG |
| ≥ 120 | EXCELLENT |

---

## 🧪 Testing

VaultKey includes a Vitest + jsdom regression suite.

```bash
# Install dependencies (one-time)
npm install

# Run the test suite
npm test

# Run in watch mode
npm run test:watch
```

Current coverage: category totals, password generation/masking/visibility, entropy strength rating, clipboard auto-clear and replacement safety, vault encrypt/decrypt round-trip (including wrong-password rejection), first-time vault password setup, legacy vault recovery, locked-vault save preservation, masked vault password entry, and application version consistency.

---

## 🔍 Full check-up (real browser)

`npm test` runs fast unit tests. For a complete check of the **whole app flow** in a real browser (real encryption, IndexedDB, service worker, downloads, timers, layout), there is a separate suite:

```bash
npm run e2e:install   # one time: downloads the browsers (Chromium, Firefox, WebKit)
npm run e2e           # Chromium, site root (about 30 seconds)
npm run e2e:full      # all three browsers, at the site root and in a /sub/ folder
```

It starts its own small local server (nothing to configure) and checks 53 things, including: generator rules, passphrases, saving to the vault, the stored file holding **no readable data**, lock/unlock/lockout/reset, backup and restore (including damaged files), CSV import/export, change password, auto-lock (fake clock), clipboard clearing, themes, layout on desktop and phone sizes, accessibility basics, offline use, and **that the app never contacts any other website**. Options: `--browser=firefox`, `--subpath`, `--headed` (watch it run). The exit code is non-zero when a check fails. Clipboard checks run on Chromium only. Real user journeys are covered too: a first-time user, saving while locked, delete all, unicode data, a 1,000-account vault, moving a backup to a brand-new browser profile, an old backup after a password change, an updated file reaching users, phone taps, and a browser that blocks storage.

---

## 📄 Version History

| Version | Changes |
|---------|---------|
| **2.1.2** | MIT License added (LICENSE, package.json, README); if the browser blocks or cannot read its storage (for example some private-browsing modes) the app now says so once and refuses to save, so an unreadable vault can never be overwritten; the service worker's offline fallback is more robust (lookup by plain URL in its own cache, normal 504 instead of a network error); 14 more real-browser checks (offline cache contents, first-time user, Settings clicks, saving while locked, delete all, unicode, 1,000 accounts, moving a backup to a new profile, old backup after a password change, update pickup, phone taps, blocked storage) |
| **2.1.1** | Security review: iteration count read from a vault file is range-checked; the old-bug recovery path now only applies to pre-1.8.0 vault files; locking removes an open plain-text export view; the app refuses to run inside another page (clickjacking); vault password needs 6+ different characters and the prompt suggests a passphrase; new SECURITY.md (design, threat model, limits, review notes); beta notice; tests for tampered vaults, fresh salt/IV per save, framing and randomness |
| **2.1.0** | Generator: the "Store the password" checkbox is gone - **Save to encrypted vault** always stores the password with the account (it used to save an entry WITHOUT the password unless the box was ticked); the duplicate small refresh button is removed. Accounts: vault tools are grouped (Backup & restore, Import / export, Vault password, Danger zone) with clearer names ("Delete all accounts", "Delete vault…"); new backup reminder (last backup date, **Backup due** badge after 30 days or when no backup exists). Only the theme choice and the last-backup date are kept in `localStorage` |
| **2.0.4** | Settings tab no longer overflows sideways on phones (character counters go to one column below 520 px); dialog text box and the two hidden file inputs have accessible names; new optional real-browser check-up suite (`npm run e2e`) |
| **2.0.3** | Service worker works when hosted in a sub-folder (e.g. GitHub Pages) and always picks up updated files (network-first, installs with `cache: "reload"`); IndexedDB writes are confirmed only after the transaction commits; restoring a backup validates its structure before replacing the vault; Clear all refuses while locked; Quick Guide wording and numbering corrected |
| **2.0.2** | Dark theme is now the default; "Match system" must be chosen explicitly in Settings → Appearance (saved choices are kept) |
| **2.0.1** | Accounts and Settings tabs fit the window height (verified from 600 px to 1080 px high and on a 390x844 phone): compact account form, one-line account rows, the account list scrolls inside the tab, import/export/backup tools moved into a collapsible section, 2x2 character counters, compact theme row |
| **2.0.0** | Source split into separate script files (`core`, `dialogs`, `vault`, `generator`, `accounts`, `csv`, `theme`, `app`); CSV import (Chrome, Bitwarden, 1Password, LastPass, generic) with duplicate detection and preview; CSV export; warning before plain-text exports; light/dark/system theme; strength colours follow the theme; test setup loads every script listed in `index.html` |
| **1.9.0** | Passphrase mode (EFF large wordlist, 4–10 words, separator/capitalize/number options); URL and notes fields on accounts (URL searchable, http/https links only); Change vault password (re-encrypts the vault); persistent-storage request with status line; TXT/PDF exports include URL and notes |
| **1.8.2** | PDF export uses a print stylesheet and cleans up after printing; generator no longer prompts to save on every regeneration (explicit Save button); editing an account keeps its password; visible locked-vault banner with Unlock button; locking clears forms; cancelling unlock no longer offers vault deletion (separate Reset vault with typed DELETE confirmation); 30-second lockout after 3 failed attempts; dialogs resolve correctly on Escape |
| **1.8.1** | Best-effort clipboard clearing after 30 seconds without overwriting newer clipboard contents; update app and service-worker cache version; correct PBKDF2 iteration count in feature documentation |
| **1.8.0** | 600k PBKDF2 key derivation with legacy-vault compatibility; confirmed 12-character vault passwords; 10-minute inactivity auto-lock; manual lock; account search and password copy; encrypted vault backup/restore; network-first PWA updates |
| **1.7.5** | Recover and re-encrypt vaults affected by the first-save password bug |
| **1.7.4** | Fixed first-time vault password setup and adding accounts to locked vaults; masked vault password entry; expanded regression tests |
| **1.7.3** | Vault no longer forced at app start — unlock only when saving; 3-strike retry with Delete/Keep buttons; correct-password unlock errors handled gracefully |
| **1.7.2** | Graceful vault unlock on startup: 3-strike password retry; on failure/cancel offers keep-or-reset choice (no OperationError surfaced); favicon link added |
| **1.7.1** | Fixed CSP frame-ancestors meta warning; graceful vault unlock on startup (clears inaccessible/corrupt vault instead of erroring); added favicon link |
| **1.7** | Direct AES-256 vault (IndexedDB, no option buttons); generator save-to-list/vault checkboxes; export shows password only for list-saved entries; custom modal dialogs replace browser alert/confirm/prompt; updated quick guide |
| 1.6 | Direct AES-256 vault encryption; IndexedDB storage; generator save checkboxes; removed manual vault UI buttons |
| 1.5 | Content-Security-Policy; show/hide password toggle; entropy-based strength rating; AES-256 vault encryption; service worker; regression tests |
| 1.4 | PWA install banner via manifest; browser native install |
| 1.3 | PWA install banner with delayed prompt |

---

## 📄 License

VaultKey is released under the **MIT License** - see [LICENSE](LICENSE). It is provided as-is, without warranty
(see the beta notice above and [SECURITY.md](SECURITY.md)): you are responsible for your vault password and for
keeping backups.

**Third-party material**
- The EFF Large Wordlist used for passphrases (`wordlist.js`) is (c) Electronic Frontier Foundation, licensed
  [CC BY 3.0 US](https://creativecommons.org/licenses/by/3.0/us/), bundled unmodified; the attribution is in the
  file header.
- No runtime libraries are used. Vitest, jsdom and Playwright are development tools only and are not distributed
  with the app.

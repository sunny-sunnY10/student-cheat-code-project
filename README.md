# Student Cheat Code

Share files, photos, videos and text between any devices with a short code, plus a built-in AI helper.
No accounts. No npm packages. Needs only **Node.js 18 or newer**.

## What you get
- **Upload file / Send text / Receive / Ask AI** buttons
- 6-character codes with letters and numbers (about 887 million combinations)
- Share link (`/?c=CODE`) so a new person can open the files straight away
- Photo, video and audio **preview**, and downloads of the **original, uncompressed** file
- **Private storage**: every file, file name and message is encrypted on disk (AES-256), stored outside the website folder, in folders named by a secret hash
- Per-code delete button for the sender, auto-delete after 24 hours
- AI helper with web search and photo understanding (needs an API key, see below)

## Run it on your computer
1. Install Node.js from https://nodejs.org (version 18 or newer).
2. Easiest: double-click **start.bat** (Windows) or **start.command** (Mac). Or open a terminal in this folder and run `node server.js`.
3. Open http://localhost:3000
See **TESTING.md** for a full checklist.
On the same Wi-Fi, a phone can use `http://YOUR-COMPUTER-IP:3000`.

## Turn on the AI helper
1. Create an account at https://console.anthropic.com and make an API key (usage is billed to you).
2. Start the server with the key:
   - Mac/Linux: `ANTHROPIC_API_KEY=your-key node server.js`
   - Windows PowerShell: `$env:ANTHROPIC_API_KEY="your-key"; node server.js`
   - On a host, add it as an environment variable named `ANTHROPIC_API_KEY`.
3. The key stays on your server. Visitors never see it.
Protect your bill: `AI_DAILY_LIMIT` (default 500 questions a day) and a per-visitor limit are built in.

## Settings (environment variables)
| Name | Default | Meaning |
|---|---|---|
| PORT | 3000 | Port to listen on |
| DATA_DIR | ./private-data | Where encrypted data lives. Point it at a big disk |
| MAX_FILE_MB | 5120 | Biggest single file (5 GB) |
| MAX_STORAGE_GB | 50 | Total space the site may use. Set it a little below your disk size |
| MAX_FILES | 50 | Files per code |
| EXPIRE_HOURS | 24 | How long a code lasts |
| SECRET_KEY | auto-generated | Encryption secret. On a host, set your own long random text and never lose it |
| ANTHROPIC_API_KEY | none | Turns on the AI helper |
| AI_MODEL | claude-sonnet-5-5 | AI model to use |
| AI_WEB_SEARCH | on | Set to `off` to disable web search in the AI helper |
| AI_DAILY_LIMIT | 500 | Maximum AI questions per day |
| ADMIN_KEY | none | Password for the owner page `/admin.html` (see reports, delete content). Off if not set |

## Put it on the internet (step by step)
You need a host that runs Node.js **and keeps a disk** (otherwise uploads vanish when it restarts). Example with Render:
1. Make a free GitHub account and create a new repository. Upload everything in this folder (not the `private-data` folder).
2. Create a Render account and click **New + > Web Service**. Connect the repository.
3. Settings: Runtime **Node**, Build Command `echo ok`, Start Command `node server.js`, and a **paid** instance type (free instances have no disk).
4. Under **Disks** add a disk, mount path `/var/data`, size as large as you need.
5. Under **Environment** add: `DATA_DIR` = `/var/data`, `SECRET_KEY` = a long random phrase, `MAX_STORAGE_GB` = a bit less than the disk size, and `ANTHROPIC_API_KEY` if you want the AI helper.
6. Click **Create Web Service**. You get a link like `https://student-cheat-code.onrender.com`.
7. For your own name (like studentcheatcode.com): buy a domain, then in Render open **Settings > Custom Domains** and follow the DNS steps. HTTPS is automatic.
8. To appear in Google: open Google Search Console, add your site, and request indexing. It can take days or weeks.
A cheap VPS (a small rented server) works too: install Node.js, copy this folder, run it with a process manager such as `pm2`, and put Caddy or Nginx in front for HTTPS.

## Before you go public
- Open `public/terms.html` and `public/privacy.html` and replace `[date]` and `[your email address]`. They are simple templates, not legal advice.
- Set `ADMIN_KEY`, then use `/admin.html` to read reports and delete content.
- Keep `SECRET_KEY` safe and **back up the data folder**. Without the key, stored files cannot be opened.
- Anyone with a code can open what it unlocks. Don't encourage sharing passwords or private IDs.
- Public upload sites can be misused. Write simple Terms and a Privacy page, and decide how you will handle abuse reports. Rules differ by country, so check the laws that apply to you.
- Watch your disk and your AI bill for the first weeks.

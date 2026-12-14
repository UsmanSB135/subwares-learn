# Subwares Learn — multi-school LMS (learn.subwares.com)

Cloudflare Worker + static front end + D1 (`subwares-learn-v2`). No R2.
Owner: usmansultanb135@gmail.com · Enquiries: info@subwares.com · Sender: no-reply@subwares.com

## Deploy (redeploys the existing `subwares-learn` Worker)

```bash
npm install
npx wrangler login

# 1. Check what is already in the database (see "Existing database" below)
npx wrangler d1 execute subwares-learn-v2 --remote --command "SELECT name FROM sqlite_master WHERE type='table' ORDER BY name"

# 2. Apply migrations (safe to repeat: only new ones run)
npx wrangler d1 migrations apply subwares-learn-v2 --remote

# 3. One-time setup token (long random value; you will type it once on /setup)
npx wrangler secret put BOOTSTRAP_TOKEN

# 4. Deploy
npx wrangler deploy
```

## Create the owner (once, ever)

1. Open **https://learn.subwares.com/setup** (this address is not linked anywhere).
2. Enter the setup token, your name, **usmansultanb135@gmail.com**, and a strong password.
3. Remove the token: `npx wrangler secret delete BOOTSTRAP_TOKEN`

After the owner exists, `/setup` redirects to the home page and the setup API answers 404,
even if the token is still set. Only `OWNER_EMAIL` can ever be the owner.
The sign-in page only has **Sign in** and **Create account**.

## How schools work

* **SUBWARES SOLUTIONS** is pre-seeded and is the home page: `learn.subwares.com`
  (also `learn.subwares.com/s/subwares-solutions`).
* Sign in as owner → **Platform: all schools → Add a school**. You get a share link such as
  `learn.subwares.com/s/green-hill-college`. Each school has its own name, colour, courses, programmes,
  students, instructors, lessons, assignments, announcements, About/Contact pages and enquiries.
* A school administrator (assigned by the owner) runs their school; they cannot see other schools.
* One account can belong to several schools (a signed-in user can "Join" another school's link).

Roles per school: school administrator · instructor (needs approval, then assignment to a course) · student
(needs enrolment approval before seeing lessons/assignments).

## Existing database

Migrations `0001` and `0002` are unchanged from the original zip; `0003` applies the fixes.
If `subwares-learn-v2` already holds tables from a *different* earlier app (different `users`/`courses` columns),
the migrations cannot reconcile them. Either create a fresh database
(`npx wrangler d1 create subwares-learn-v3`, then update the `database_id`/`database_name` and the `migrate` script),
or export the old data first. If it is empty, or only had this project's earlier migrations, just run step 2.

## Custom domain

`wrangler.toml` attaches `learn.subwares.com` to this Worker. If deploy reports that the hostname already has
a DNS record, delete that `learn` record in Cloudflare DNS (or remove the `routes` block and attach the domain
under Worker → Settings → Domains & Routes).

## Local testing

```bash
cp .dev.vars.example .dev.vars
npm run migrate:local
npm run dev          # then open http://localhost:8787/setup
```

## Not included yet

Email sending (password reset, verification, notifications), direct file uploads (students paste a share link),
cohorts/attendance screens and certificate PDFs. Enquiries from the contact form are stored and shown in the
school dashboard; they are not emailed.





trigger build

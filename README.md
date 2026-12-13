# Subwares Learn (multi-school LMS for polytechnics and colleges)

Cloudflare Worker + D1 only. Email through Resend. No R2, no Supabase.

## What it does
- Many schools, each in its own private workspace (sign up, platform owner approves).
- Roles: platform owner, school admin, lecturer, student.
- Biometric clearance: every person registers their own phone or laptop fingerprint/face unlock (passkey) the first time, and uses it at every sign-in. Students and lecturers also give a registration photo that only the school admin (and the lecturer, for attendance) can see. No fingerprint or face data is ever stored; only a public key.
- Academics: departments, programmes and levels, semesters, courses, lecturer assignment, enrolment by programme level or reg numbers.
- Teaching: lessons with links, assignments with deadlines and marking, timed auto-marked quizzes (server-side timer, answers never sent to students).
- Results: CA (30) and exam (70), editable grading scale (default ND 4-point), GPA and CGPA, release per course, printable transcript.
- Attendance: lecturer opens a session, students confirm with fingerprint/face, lecturer sees the report and photo.
- Notices (school-wide and per course), support tickets to the platform owner, password reset by email (students without email: admin sets a password), login lockouts, per-school data isolation.

## Deploy
1. `npm install`, `npx wrangler login`
2. `npx wrangler d1 create subwares-learn`, paste the id into `wrangler.toml`
3. Secrets: `JWT_SECRET`, `SETUP_CODE`, `RESEND_API_KEY`, `MAIL_FROM` (`npx wrangler secret put NAME`)
4. `npx wrangler deploy`
5. Cloudflare > subwares-learn > Settings > Domains & Routes > add `learn.subwares.com`
6. Open `https://learn.subwares.com/#owner`, enter email, password and the SETUP_CODE once to create the platform owner.
7. A school registers on the home page; approve it under Schools.

Passkeys need HTTPS and are tied to the domain. Pick the final domain before schools register devices; changing it later makes everyone register again.

## Tests
`npm test` (passkey crypto, sign-in, full LMS API) and `node test/e2e.mjs` (browser with a virtual fingerprint sensor; needs Playwright).

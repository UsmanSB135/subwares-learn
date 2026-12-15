-- Additive: lets each school (and the platform owner) design their login/landing pages.
ALTER TABLE schools ADD COLUMN design_json TEXT;
ALTER TABLE schools ADD COLUMN logo_data TEXT;
ALTER TABLE schools ADD COLUMN logo_mime TEXT;
CREATE TABLE IF NOT EXISTS platform_settings (
  key TEXT PRIMARY KEY,
  value TEXT,
  updated_at TEXT NOT NULL DEFAULT (datetime('now'))
);

UPDATE schools SET design_json='{"primary": "#0b1f66", "accent": "#1aa3e8", "layout": "split", "watermark": true, "hero_title": "Learn. Build. Engineer.", "hero_text": "Practical programming and electronics training from Subwares Solutions: software, hardware and expertise in one place.", "welcome_title": "Welcome to Subwares Solutions School", "welcome_text": "We are glad you are here. Our Beginner Programme (4 weeks) and Advanced Programme (10 weeks) are hands-on: you read, build, test and show your work. Take it week by week, ask questions in the course forum, and submit your work on time.", "student_notes": "1. Use Sign up the first time, then Log in with your email and password.\n2. Apply for a course. You will get an email when your application is approved.\n3. Open your course, work through each week, mark lessons done, and submit assignments before the due date.\n4. Forgot your password? Use Forgot password on the login page. The reset link works for one hour.", "instructor_notes": "1. Sign up as an instructor and wait for approval from the school administrator.\n2. Once approved and assigned to a course, open it to edit weeks, lessons, assignments, quizzes and rubrics.\n3. Grade submissions with the rubric, give feedback, and mark attendance for your cohort.", "login_note": "Need help? Email info@subwares.com.", "footer_note": "We build it. We fix it. We teach it."}' WHERE id='school-subwares' AND design_json IS NULL;

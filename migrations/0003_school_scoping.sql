-- 0003: make every school fully independent and fix issues in 0001/0002.

-- Correct enquiry address for the pre-seeded school (0002 used the no-reply sender).
UPDATE schools SET contact_email = 'info@subwares.com' WHERE id = 'school-subwares';

-- "pages" had slug as the only key, so two schools could not both have an "about" page.
CREATE TABLE pages_v2 (
  school_id  TEXT NOT NULL REFERENCES schools(id) ON DELETE CASCADE,
  slug       TEXT NOT NULL,
  title      TEXT NOT NULL,
  body       TEXT DEFAULT '',
  updated_by TEXT REFERENCES users(id),
  updated_at TEXT NOT NULL DEFAULT CURRENT_TIMESTAMP,
  PRIMARY KEY (school_id, slug)
);
INSERT INTO pages_v2 (school_id, slug, title, body, updated_by, updated_at)
  SELECT COALESCE(school_id, 'school-subwares'), slug, title, body, updated_by, updated_at FROM pages;
DROP TABLE pages;
ALTER TABLE pages_v2 RENAME TO pages;

UPDATE pages SET
  title = 'About Subwares Solutions',
  body  = 'Subwares Solutions is one team that combines computer science, electrical and electronics engineering and hands-on technical skill. We build it, we fix it, and we teach it.'
WHERE school_id = 'school-subwares' AND slug = 'about';
UPDATE pages SET
  title = 'Contact Us',
  body  = 'For programme and enrolment enquiries, email info@subwares.com or use the enquiry form. We are available Monday to Friday, 8am to 5pm.'
WHERE school_id = 'school-subwares' AND slug = 'contact';

-- A NULL cohort_id made UNIQUE(student_id, course_id, cohort_id) useless, allowing repeat applications.
CREATE UNIQUE INDEX IF NOT EXISTS uq_enrollment_no_cohort
  ON enrollments(student_id, course_id) WHERE cohort_id IS NULL;

-- Enquiries sent from the public contact form (read by school administrators).
CREATE TABLE IF NOT EXISTS enquiries (
  id         TEXT PRIMARY KEY,
  school_id  TEXT NOT NULL REFERENCES schools(id) ON DELETE CASCADE,
  name       TEXT NOT NULL,
  email      TEXT NOT NULL,
  message    TEXT NOT NULL,
  status     TEXT NOT NULL DEFAULT 'new',
  created_at TEXT NOT NULL DEFAULT CURRENT_TIMESTAMP
);

-- Simple brute-force / spam throttle.
CREATE TABLE IF NOT EXISTS rate_limits (
  key          TEXT PRIMARY KEY,
  count        INTEGER NOT NULL,
  window_start INTEGER NOT NULL
);

CREATE INDEX IF NOT EXISTS idx_enquiries_school     ON enquiries(school_id, created_at);
CREATE INDEX IF NOT EXISTS idx_lessons_school       ON lessons(school_id, course_id);
CREATE INDEX IF NOT EXISTS idx_assignments_school   ON assignments(school_id, course_id);
CREATE INDEX IF NOT EXISTS idx_announcements_school ON announcements(school_id, created_at);
CREATE INDEX IF NOT EXISTS idx_applications_school  ON instructor_applications(school_id, status);
CREATE INDEX IF NOT EXISTS idx_sessions_expiry      ON sessions(expires_at);

-- Multi-school foundation. Each institution has a public share URL under /s/<slug>.
PRAGMA foreign_keys = ON;
CREATE TABLE IF NOT EXISTS schools (
  id TEXT PRIMARY KEY,
  name TEXT NOT NULL,
  slug TEXT NOT NULL UNIQUE,
  description TEXT DEFAULT '',
  logo_url TEXT DEFAULT '',
  brand_color TEXT DEFAULT '#087f8c',
  contact_email TEXT DEFAULT '',
  status TEXT NOT NULL DEFAULT 'active' CHECK(status IN ('active','suspended','pending')),
  created_at TEXT NOT NULL DEFAULT CURRENT_TIMESTAMP
);
CREATE TABLE IF NOT EXISTS school_memberships (
  id TEXT PRIMARY KEY,
  school_id TEXT NOT NULL REFERENCES schools(id) ON DELETE CASCADE,
  user_id TEXT NOT NULL REFERENCES users(id) ON DELETE CASCADE,
  school_role TEXT NOT NULL CHECK(school_role IN ('school_admin','instructor','student')),
  status TEXT NOT NULL DEFAULT 'active',
  created_at TEXT NOT NULL DEFAULT CURRENT_TIMESTAMP,
  UNIQUE(school_id,user_id)
);
CREATE TABLE IF NOT EXISTS school_invites (
  id TEXT PRIMARY KEY,
  school_id TEXT NOT NULL REFERENCES schools(id) ON DELETE CASCADE,
  invite_code TEXT NOT NULL UNIQUE,
  created_by TEXT REFERENCES users(id),
  expires_at TEXT,
  active INTEGER NOT NULL DEFAULT 1,
  created_at TEXT NOT NULL DEFAULT CURRENT_TIMESTAMP
);
CREATE TABLE IF NOT EXISTS school_domains (
  id TEXT PRIMARY KEY,
  school_id TEXT NOT NULL REFERENCES schools(id) ON DELETE CASCADE,
  hostname TEXT NOT NULL UNIQUE,
  verified INTEGER NOT NULL DEFAULT 0
);
ALTER TABLE users ADD COLUMN platform_role TEXT NOT NULL DEFAULT 'user';
ALTER TABLE programmes ADD COLUMN school_id TEXT REFERENCES schools(id);
ALTER TABLE courses ADD COLUMN school_id TEXT REFERENCES schools(id);
ALTER TABLE instructor_applications ADD COLUMN school_id TEXT REFERENCES schools(id);
ALTER TABLE cohorts ADD COLUMN school_id TEXT REFERENCES schools(id);
ALTER TABLE course_assignments ADD COLUMN school_id TEXT REFERENCES schools(id);
ALTER TABLE enrollments ADD COLUMN school_id TEXT REFERENCES schools(id);
ALTER TABLE lessons ADD COLUMN school_id TEXT REFERENCES schools(id);
ALTER TABLE assignments ADD COLUMN school_id TEXT REFERENCES schools(id);
ALTER TABLE submissions ADD COLUMN school_id TEXT REFERENCES schools(id);
ALTER TABLE announcements ADD COLUMN school_id TEXT REFERENCES schools(id);
ALTER TABLE attendance ADD COLUMN school_id TEXT REFERENCES schools(id);
ALTER TABLE certificates ADD COLUMN school_id TEXT REFERENCES schools(id);
ALTER TABLE pages ADD COLUMN school_id TEXT REFERENCES schools(id);
ALTER TABLE audit_logs ADD COLUMN school_id TEXT REFERENCES schools(id);
INSERT OR IGNORE INTO schools(id,name,slug,description,brand_color,contact_email,status)
VALUES('school-subwares','SUBWARES SOLUTIONS','subwares-solutions','Computing, electronics, engineering, repair and practical technology learning.','#087f8c','no-reply@subwares.com','active');
UPDATE users SET platform_role='platform_super_admin' WHERE role='owner';
UPDATE programmes SET school_id='school-subwares' WHERE school_id IS NULL;
UPDATE courses SET school_id='school-subwares' WHERE school_id IS NULL;
UPDATE instructor_applications SET school_id='school-subwares' WHERE school_id IS NULL;
UPDATE cohorts SET school_id='school-subwares' WHERE school_id IS NULL;
UPDATE course_assignments SET school_id='school-subwares' WHERE school_id IS NULL;
UPDATE enrollments SET school_id='school-subwares' WHERE school_id IS NULL;
UPDATE lessons SET school_id='school-subwares' WHERE school_id IS NULL;
UPDATE assignments SET school_id='school-subwares' WHERE school_id IS NULL;
UPDATE submissions SET school_id='school-subwares' WHERE school_id IS NULL;
UPDATE announcements SET school_id='school-subwares' WHERE school_id IS NULL;
UPDATE attendance SET school_id='school-subwares' WHERE school_id IS NULL;
UPDATE certificates SET school_id='school-subwares' WHERE school_id IS NULL;
UPDATE pages SET school_id='school-subwares' WHERE school_id IS NULL;
UPDATE audit_logs SET school_id='school-subwares' WHERE school_id IS NULL;
INSERT OR IGNORE INTO school_memberships(id,school_id,user_id,school_role)
SELECT 'membership-'||id,'school-subwares',id,CASE WHEN role='owner' THEN 'school_admin' WHEN role='instructor' THEN 'instructor' ELSE 'student' END FROM users;
INSERT OR IGNORE INTO courses(id,school_id,programme_id,title,slug,summary,description,duration_weeks,status)
VALUES
('course-subwares-foundations','school-subwares','prog-foundations','Programming + Electronics Foundations','subwares-programming-electronics-foundations','Four-week beginner programme combining basic electronics and programming fundamentals.','A beginner-friendly programme covering basic electronics and programming fundamentals together.',4,'published'),
('course-subwares-embedded','school-subwares','prog-embedded','Practical Embedded Systems','subwares-practical-embedded-systems','Ten-week advanced practical programme focused on embedded systems and projects.','Practical microcontroller development, circuit building, testing, troubleshooting and a capstone project.',10,'published');
CREATE INDEX IF NOT EXISTS idx_school_memberships_user ON school_memberships(user_id,school_id);
CREATE INDEX IF NOT EXISTS idx_school_courses ON courses(school_id,status);
CREATE INDEX IF NOT EXISTS idx_school_enrollments ON enrollments(school_id,student_id);

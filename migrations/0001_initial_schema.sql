PRAGMA foreign_keys = ON;
CREATE TABLE IF NOT EXISTS users (
 id TEXT PRIMARY KEY, full_name TEXT NOT NULL, email TEXT NOT NULL UNIQUE,
 password_hash TEXT NOT NULL, role TEXT NOT NULL CHECK(role IN ('student','instructor','owner')),
 status TEXT NOT NULL DEFAULT 'active', email_verified INTEGER NOT NULL DEFAULT 0,
 created_at TEXT NOT NULL DEFAULT CURRENT_TIMESTAMP
);
CREATE TABLE IF NOT EXISTS sessions (
 token_hash TEXT PRIMARY KEY, user_id TEXT NOT NULL REFERENCES users(id) ON DELETE CASCADE,
 expires_at TEXT NOT NULL, created_at TEXT NOT NULL DEFAULT CURRENT_TIMESTAMP
);
CREATE TABLE IF NOT EXISTS programmes (
 id TEXT PRIMARY KEY, title TEXT NOT NULL, slug TEXT NOT NULL UNIQUE,
 description TEXT DEFAULT '', duration_weeks INTEGER DEFAULT 0,
 active INTEGER NOT NULL DEFAULT 1, created_at TEXT NOT NULL DEFAULT CURRENT_TIMESTAMP
);
CREATE TABLE IF NOT EXISTS courses (
 id TEXT PRIMARY KEY, programme_id TEXT REFERENCES programmes(id) ON DELETE SET NULL,
 title TEXT NOT NULL, slug TEXT NOT NULL UNIQUE, summary TEXT DEFAULT '',
 description TEXT DEFAULT '', duration_weeks INTEGER DEFAULT 0,
 delivery_modes TEXT NOT NULL DEFAULT '["self-paced","instructor-led"]',
 enrollment_limit INTEGER, status TEXT NOT NULL DEFAULT 'draft',
 created_by TEXT REFERENCES users(id), created_at TEXT NOT NULL DEFAULT CURRENT_TIMESTAMP
);
CREATE TABLE IF NOT EXISTS instructor_applications (
 id TEXT PRIMARY KEY, user_id TEXT NOT NULL REFERENCES users(id) ON DELETE CASCADE,
 qualifications TEXT DEFAULT '', skills TEXT DEFAULT '', proposed_courses TEXT DEFAULT '',
 experience TEXT DEFAULT '', status TEXT NOT NULL DEFAULT 'pending',
 reviewed_by TEXT REFERENCES users(id), created_at TEXT NOT NULL DEFAULT CURRENT_TIMESTAMP
);
CREATE TABLE IF NOT EXISTS cohorts (
 id TEXT PRIMARY KEY, course_id TEXT NOT NULL REFERENCES courses(id) ON DELETE CASCADE,
 name TEXT NOT NULL, delivery_mode TEXT NOT NULL CHECK(delivery_mode IN ('self-paced','instructor-led')),
 capacity INTEGER, starts_at TEXT, ends_at TEXT, status TEXT NOT NULL DEFAULT 'active'
);
CREATE TABLE IF NOT EXISTS course_assignments (
 id TEXT PRIMARY KEY, course_id TEXT NOT NULL REFERENCES courses(id) ON DELETE CASCADE,
 instructor_id TEXT NOT NULL REFERENCES users(id) ON DELETE CASCADE,
 cohort_id TEXT REFERENCES cohorts(id) ON DELETE SET NULL,
 assigned_by TEXT REFERENCES users(id), created_at TEXT NOT NULL DEFAULT CURRENT_TIMESTAMP
);
CREATE TABLE IF NOT EXISTS enrollments (
 id TEXT PRIMARY KEY, student_id TEXT NOT NULL REFERENCES users(id) ON DELETE CASCADE,
 course_id TEXT NOT NULL REFERENCES courses(id) ON DELETE CASCADE,
 cohort_id TEXT REFERENCES cohorts(id) ON DELETE SET NULL,
 delivery_mode TEXT NOT NULL DEFAULT 'self-paced', status TEXT NOT NULL DEFAULT 'pending',
 enrolled_at TEXT NOT NULL DEFAULT CURRENT_TIMESTAMP, UNIQUE(student_id, course_id, cohort_id)
);
CREATE TABLE IF NOT EXISTS lessons (
 id TEXT PRIMARY KEY, course_id TEXT NOT NULL REFERENCES courses(id) ON DELETE CASCADE,
 title TEXT NOT NULL, body TEXT DEFAULT '', resource_url TEXT DEFAULT '',
 sort_order INTEGER NOT NULL DEFAULT 0, published INTEGER NOT NULL DEFAULT 0,
 created_by TEXT REFERENCES users(id), updated_at TEXT NOT NULL DEFAULT CURRENT_TIMESTAMP
);
CREATE TABLE IF NOT EXISTS assignments (
 id TEXT PRIMARY KEY, course_id TEXT NOT NULL REFERENCES courses(id) ON DELETE CASCADE,
 title TEXT NOT NULL, instructions TEXT DEFAULT '', resource_url TEXT DEFAULT '',
 due_at TEXT, rubric_json TEXT NOT NULL DEFAULT '[]',
 max_score REAL NOT NULL DEFAULT 100, published INTEGER NOT NULL DEFAULT 0,
 created_by TEXT REFERENCES users(id), created_at TEXT NOT NULL DEFAULT CURRENT_TIMESTAMP
);
CREATE TABLE IF NOT EXISTS submissions (
 id TEXT PRIMARY KEY, assignment_id TEXT NOT NULL REFERENCES assignments(id) ON DELETE CASCADE,
 student_id TEXT NOT NULL REFERENCES users(id) ON DELETE CASCADE,
 response_text TEXT DEFAULT '', attachment_url TEXT DEFAULT '',
 status TEXT NOT NULL DEFAULT 'submitted', score REAL, feedback TEXT DEFAULT '',
 graded_by TEXT REFERENCES users(id), submitted_at TEXT NOT NULL DEFAULT CURRENT_TIMESTAMP,
 graded_at TEXT, UNIQUE(assignment_id, student_id)
);
CREATE TABLE IF NOT EXISTS announcements (
 id TEXT PRIMARY KEY, course_id TEXT REFERENCES courses(id) ON DELETE CASCADE,
 title TEXT NOT NULL, body TEXT NOT NULL, published INTEGER NOT NULL DEFAULT 0,
 created_by TEXT REFERENCES users(id), created_at TEXT NOT NULL DEFAULT CURRENT_TIMESTAMP
);
CREATE TABLE IF NOT EXISTS attendance (
 id TEXT PRIMARY KEY, cohort_id TEXT NOT NULL REFERENCES cohorts(id) ON DELETE CASCADE,
 student_id TEXT NOT NULL REFERENCES users(id) ON DELETE CASCADE,
 session_date TEXT NOT NULL, status TEXT NOT NULL DEFAULT 'present',
 marked_by TEXT REFERENCES users(id), UNIQUE(cohort_id, student_id, session_date)
);
CREATE TABLE IF NOT EXISTS certificates (
 id TEXT PRIMARY KEY, student_id TEXT NOT NULL REFERENCES users(id) ON DELETE CASCADE,
 course_id TEXT NOT NULL REFERENCES courses(id) ON DELETE CASCADE,
 certificate_number TEXT NOT NULL UNIQUE, issued_at TEXT NOT NULL DEFAULT CURRENT_TIMESTAMP,
 status TEXT NOT NULL DEFAULT 'issued', approved_by TEXT REFERENCES users(id),
 verification_code TEXT NOT NULL UNIQUE
);
CREATE TABLE IF NOT EXISTS pages (
 slug TEXT PRIMARY KEY, title TEXT NOT NULL, body TEXT DEFAULT '',
 updated_by TEXT REFERENCES users(id), updated_at TEXT NOT NULL DEFAULT CURRENT_TIMESTAMP
);
CREATE TABLE IF NOT EXISTS audit_logs (
 id TEXT PRIMARY KEY, actor_id TEXT REFERENCES users(id), action TEXT NOT NULL,
 entity_type TEXT, entity_id TEXT, details TEXT DEFAULT '', created_at TEXT NOT NULL DEFAULT CURRENT_TIMESTAMP
);
CREATE INDEX IF NOT EXISTS idx_courses_status ON courses(status);
CREATE INDEX IF NOT EXISTS idx_enrollments_student ON enrollments(student_id);
CREATE INDEX IF NOT EXISTS idx_assignments_course ON assignments(course_id);
CREATE INDEX IF NOT EXISTS idx_submissions_assignment ON submissions(assignment_id);
INSERT OR IGNORE INTO programmes(id,title,slug,description,duration_weeks) VALUES
 ('prog-foundations','Programming + Electronics Foundations','foundations','Four-week beginner programme combining basic electronics and programming fundamentals.',4),
 ('prog-embedded','Practical Embedded Systems','practical-embedded','Ten-week advanced practical programme focused on embedded systems and projects.',10);
INSERT OR IGNORE INTO pages(slug,title,body) VALUES
 ('about','About Subwares Solutions','Computing, engineering, repair and learning.'),
 ('contact','Contact Us','Contact Subwares Solutions for programme and platform enquiries.');

-- 0004: Moodle-style classroom features. Everything here is additive: existing users, schools,
-- courses, enrolments, lessons, assignments, submissions and certificates are kept as they are.

-- Password reset and email verification tokens (only a hash of the token is stored).
CREATE TABLE IF NOT EXISTS password_tokens (
  token_hash TEXT PRIMARY KEY,
  user_id    TEXT NOT NULL REFERENCES users(id) ON DELETE CASCADE,
  purpose    TEXT NOT NULL DEFAULT 'reset',
  expires_at TEXT NOT NULL,
  used       INTEGER NOT NULL DEFAULT 0,
  created_at TEXT NOT NULL DEFAULT CURRENT_TIMESTAMP
);
CREATE INDEX IF NOT EXISTS idx_password_tokens_user ON password_tokens(user_id, purpose);

ALTER TABLE schools ADD COLUMN student_limit INTEGER;
ALTER TABLE schools ADD COLUMN notes TEXT DEFAULT '';

ALTER TABLE courses ADD COLUMN prerequisite_course_id TEXT;
ALTER TABLE courses ADD COLUMN pass_mark REAL NOT NULL DEFAULT 50;
ALTER TABLE courses ADD COLUMN outcomes TEXT DEFAULT '';
ALTER TABLE courses ADD COLUMN requirements TEXT DEFAULT '';
ALTER TABLE courses ADD COLUMN delivery_info TEXT DEFAULT '';

-- One row per teaching week: its overview and conclusion shown at the top and bottom of the week.
CREATE TABLE IF NOT EXISTS course_weeks (
  course_id  TEXT NOT NULL REFERENCES courses(id) ON DELETE CASCADE,
  week       INTEGER NOT NULL,
  school_id  TEXT REFERENCES schools(id),
  title      TEXT NOT NULL DEFAULT '',
  overview   TEXT DEFAULT '',
  conclusion TEXT DEFAULT '',
  PRIMARY KEY (course_id, week)
);

ALTER TABLE lessons ADD COLUMN week INTEGER NOT NULL DEFAULT 1;
ALTER TABLE lessons ADD COLUMN kind TEXT NOT NULL DEFAULT 'reading';
ALTER TABLE lessons ADD COLUMN file_id TEXT;

ALTER TABLE assignments ADD COLUMN week INTEGER NOT NULL DEFAULT 1;
ALTER TABLE assignments ADD COLUMN weight REAL NOT NULL DEFAULT 0;

ALTER TABLE submissions ADD COLUMN rubric_scores TEXT NOT NULL DEFAULT '[]';
ALTER TABLE submissions ADD COLUMN file_id TEXT;

ALTER TABLE enrollments ADD COLUMN note TEXT DEFAULT '';

ALTER TABLE cohorts ADD COLUMN venue TEXT DEFAULT '';
ALTER TABLE cohorts ADD COLUMN timetable TEXT DEFAULT '';

ALTER TABLE certificates ADD COLUMN revoked_at TEXT;
ALTER TABLE certificates ADD COLUMN final_score REAL;

-- Quizzes / knowledge checks / final assessments (multiple choice, marked automatically).
CREATE TABLE IF NOT EXISTS quizzes (
  id TEXT PRIMARY KEY,
  school_id TEXT NOT NULL REFERENCES schools(id),
  course_id TEXT NOT NULL REFERENCES courses(id) ON DELETE CASCADE,
  week INTEGER NOT NULL DEFAULT 1,
  title TEXT NOT NULL,
  instructions TEXT DEFAULT '',
  time_limit_min INTEGER,
  weight REAL NOT NULL DEFAULT 0,
  max_attempts INTEGER NOT NULL DEFAULT 1,
  published INTEGER NOT NULL DEFAULT 0,
  created_by TEXT REFERENCES users(id),
  created_at TEXT NOT NULL DEFAULT CURRENT_TIMESTAMP
);
CREATE TABLE IF NOT EXISTS quiz_questions (
  id TEXT PRIMARY KEY,
  quiz_id TEXT NOT NULL REFERENCES quizzes(id) ON DELETE CASCADE,
  sort_order INTEGER NOT NULL DEFAULT 0,
  text TEXT NOT NULL,
  options_json TEXT NOT NULL DEFAULT '[]',
  correct INTEGER NOT NULL DEFAULT 0,
  marks REAL NOT NULL DEFAULT 1
);
CREATE TABLE IF NOT EXISTS quiz_attempts (
  id TEXT PRIMARY KEY,
  school_id TEXT NOT NULL REFERENCES schools(id),
  quiz_id TEXT NOT NULL REFERENCES quizzes(id) ON DELETE CASCADE,
  student_id TEXT NOT NULL REFERENCES users(id) ON DELETE CASCADE,
  attempt_no INTEGER NOT NULL DEFAULT 1,
  answers_json TEXT NOT NULL DEFAULT '[]',
  score REAL NOT NULL DEFAULT 0,
  max_score REAL NOT NULL DEFAULT 0,
  submitted_at TEXT NOT NULL DEFAULT CURRENT_TIMESTAMP
);

CREATE TABLE IF NOT EXISTS lesson_progress (
  student_id TEXT NOT NULL REFERENCES users(id) ON DELETE CASCADE,
  lesson_id  TEXT NOT NULL REFERENCES lessons(id) ON DELETE CASCADE,
  completed_at TEXT NOT NULL DEFAULT CURRENT_TIMESTAMP,
  PRIMARY KEY (student_id, lesson_id)
);

-- Discussion forum (threads have parent_id NULL, replies point at the thread).
CREATE TABLE IF NOT EXISTS forum_posts (
  id TEXT PRIMARY KEY,
  school_id TEXT NOT NULL REFERENCES schools(id),
  course_id TEXT NOT NULL REFERENCES courses(id) ON DELETE CASCADE,
  week INTEGER NOT NULL DEFAULT 0,
  parent_id TEXT,
  user_id TEXT NOT NULL REFERENCES users(id) ON DELETE CASCADE,
  title TEXT DEFAULT '',
  body TEXT NOT NULL,
  created_at TEXT NOT NULL DEFAULT CURRENT_TIMESTAMP
);

CREATE TABLE IF NOT EXISTS notifications (
  id TEXT PRIMARY KEY,
  user_id TEXT NOT NULL REFERENCES users(id) ON DELETE CASCADE,
  school_id TEXT,
  title TEXT NOT NULL,
  body TEXT DEFAULT '',
  link TEXT DEFAULT '',
  read INTEGER NOT NULL DEFAULT 0,
  created_at TEXT NOT NULL DEFAULT CURRENT_TIMESTAMP
);

-- Uploaded documents (textbooks, Word/PDF submissions). Stored in D1 as base64, so there is no R2 bucket to manage.
CREATE TABLE IF NOT EXISTS files (
  id TEXT PRIMARY KEY,
  school_id TEXT NOT NULL REFERENCES schools(id),
  user_id TEXT NOT NULL REFERENCES users(id) ON DELETE CASCADE,
  kind TEXT NOT NULL DEFAULT 'material',
  name TEXT NOT NULL,
  mime TEXT NOT NULL DEFAULT 'application/octet-stream',
  size INTEGER NOT NULL DEFAULT 0,
  data TEXT NOT NULL,
  created_at TEXT NOT NULL DEFAULT CURRENT_TIMESTAMP
);

CREATE INDEX IF NOT EXISTS idx_lessons_week        ON lessons(course_id, week, sort_order);
CREATE INDEX IF NOT EXISTS idx_assignments_week    ON assignments(course_id, week);
CREATE INDEX IF NOT EXISTS idx_quizzes_course      ON quizzes(course_id, week);
CREATE INDEX IF NOT EXISTS idx_attempts_student    ON quiz_attempts(student_id, quiz_id);
CREATE INDEX IF NOT EXISTS idx_forum_course        ON forum_posts(course_id, week, created_at);
CREATE INDEX IF NOT EXISTS idx_notifications_user  ON notifications(user_id, read, created_at);
CREATE INDEX IF NOT EXISTS idx_files_school        ON files(school_id, kind);
CREATE INDEX IF NOT EXISTS idx_attendance_cohort   ON attendance(cohort_id, session_date);

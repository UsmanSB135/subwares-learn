// Grade calculation shared by the gradebook, the student view and certificate eligibility.
// Every published assignment or quiz with a weight above zero counts towards the final mark.
import { all } from './core.js';

export async function gradeSheets(c, course, studentIds) {
  const assigns = await all(c, 'SELECT id,title,week,weight,max_score FROM assignments WHERE course_id=? AND published=1 AND weight>0 ORDER BY week,created_at', course.id);
  const quizzes = await all(c, 'SELECT id,title,week,weight FROM quizzes WHERE course_id=? AND published=1 AND weight>0 ORDER BY week,created_at', course.id);
  const subs = assigns.length ? await all(c, `SELECT assignment_id,student_id,status,score FROM submissions WHERE assignment_id IN (${assigns.map(() => '?').join(',')})`, ...assigns.map((a) => a.id)) : [];
  const atts = quizzes.length ? await all(c, `SELECT quiz_id,student_id,MAX(score*1.0/CASE WHEN max_score>0 THEN max_score ELSE 1 END) AS pct FROM quiz_attempts WHERE quiz_id IN (${quizzes.map(() => '?').join(',')}) GROUP BY quiz_id,student_id`, ...quizzes.map((q) => q.id)) : [];
  const subMap = new Map(subs.map((s) => [s.assignment_id + '|' + s.student_id, s]));
  const attMap = new Map(atts.map((a) => [a.quiz_id + '|' + a.student_id, a]));
  const total = [...assigns, ...quizzes].reduce((t, i) => t + i.weight, 0);
  const out = {};
  for (const sid of studentIds) {
    const items = [];
    for (const a of assigns) {
      const s = subMap.get(a.id + '|' + sid);
      const graded = s && s.status === 'graded' && s.score != null;
      items.push({ type: 'assignment', id: a.id, title: a.title, week: a.week, weight: a.weight, state: !s ? 'missing' : graded ? 'graded' : s.status, score: graded ? s.score : null, max: a.max_score, pct: graded ? s.score / a.max_score : null });
    }
    for (const q of quizzes) {
      const t = attMap.get(q.id + '|' + sid);
      items.push({ type: 'quiz', id: q.id, title: q.title, week: q.week, weight: q.weight, state: t ? 'graded' : 'missing', score: null, max: null, pct: t ? t.pct : null });
    }
    items.sort((x, y) => x.week - y.week);
    const earned = items.reduce((t, i) => t + (i.pct == null ? 0 : i.pct * i.weight), 0);
    const complete = items.length > 0 && items.every((i) => i.pct != null);
    const final = total > 0 ? Math.round((earned / total) * 1000) / 10 : null;
    out[sid] = { items, final, complete, passed: complete && final != null && final >= course.pass_mark, total_weight: total };
  }
  return out;
}

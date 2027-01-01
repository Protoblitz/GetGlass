// Every number behind reviews and question picking, in one place. scheduler.js and model.js read them from here.
export const STUDY = {
  // Reviews: how many days something stays remembered (stability), by how the answer went
  first: { sure: 3, unsure: 2 },     // first right answer
  grow: { sure: 2.5, unsure: 1.4 },  // times this for a right answer on a later day
  reset: 1,                          // wrong, or right by guessing
  sureWrongCheck: 7,                 // sure but wrong: one more check this many days later
  masteredDays: 3,                   // right on this many different days, not counting guesses
  // Longest gap, as a share of the days left: near at 30 days or fewer, far at 365 or more, a straight line between
  cap: { near: 0.20, nearDays: 30, far: 0.07, farDays: 365, noExam: 60 },
  retryAfter: 5,                     // a missed question returns in the same set after this many others
  // Which reviews come first. The four weights add up to 1.
  weights: { risk: 0.40, weakness: 0.25, exam: 0.20, confidentError: 0.15 },
  // New questions: out of this many from a topic, take the one nearest this chance of being right. Jaiden's spec said
  // 0.78, but on a simulated student that lost 1 to 6 points on new questions at State against 0.6: too many were already known.
  window: 20, target: 0.6,
  maxRun: 2,                         // most questions in a row from one topic
  newShare: 0.5, newPerDay: 30,      // while reviews wait: most new questions, as a share of a set and in a day
  // Skill in a topic against difficulty of a question (Elo)
  k: 0.4, kFade: 0.05, kMin: 0.05,
  start: { easy: -1.2, medium: 0, hard: 1.2 }, // where the difficulty estimates begin; not rated counts as medium
  // The study plan (plan-model.js). A weekend day carries this many weekdays' work. Reviews can go up to the floor
  // when few new ones are left, and set is how many questions "Keep Going" lines up at a time.
  plan: { weekend: 2, reviewFloor: 15, set: 20 },
};

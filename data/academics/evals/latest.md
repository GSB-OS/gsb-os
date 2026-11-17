# Academics evals, 2026-11-12

No hard failures. Schema errors and quoted runs are both within thresholds.json.

## Deterministic checks

| Check | Insights | Syllabi |
|---|---|---|
| Files | 186 | 156 |
| Schema pass | 100% | 100% |
| Word and list limits met | 95% | 90% |
| Runs of 12+ words shared with the source | 0 | 3 |
| Exclamation marks or emoji | 0 | 1 |

Grading weights add up to 100 in 130 of the 130 syllabi where every weight is a number. 3 are partly weighted and 23 give no weights.

Syllabus group_work matches the file's own assignment list in 126 of 137 files. The others are GSBGEN 312, GSBGEN 542, GSBGID 502, GSBGID 503, MGTECON 200, OB 345, OB 363, OB 374, OB 375, STRAMGT 512, STRAMGT 516.

## Agreement with the Registrar

Disagreement is expected now and then, since syllabi can be newer than the Registrar and students misremember, so these are rates to watch.

| Comparison | Field | Agree | Rate |
|---|---|---|---|
| Syllabus, same term | final_exam | 63/65 | 97% |
| Syllabus, same term | midterm | 63/65 | 97% |
| Syllabus, same term | group_work | 50/55 | 91% |
| Syllabus, other 2026-27 term | final_exam | 53/53 | 100% |
| Syllabus, other 2026-27 term | midterm | 52/53 | 98% |
| Syllabus, other 2026-27 term | group_work | 32/41 | 78% |
| Comment summary | final_exam | 135/135 | 100% |
| Comment summary | midterm | 134/134 | 100% |
| Comment summary | group_projects | 116/116 | 100% |

Each disagreement is listed below.

- ACCT 212, syllabus, same term, final_exam. Output says no, Registrar says yes (Take-home Final).
- GSBGEN 334, syllabus, same term, final_exam. Output says yes, Registrar says no (No Exam).
- ACCT 212, syllabus, same term, midterm. Output says yes, Registrar says no (Take-home Final).
- GSBGEN 315, syllabus, same term, midterm. Output says yes, Registrar says no (No Exam).
- GSBGEN 312, syllabus, same term, group_work. Output says yes, Registrar says no (8 Individual Projects/Papers).
- GSBGEN 346, syllabus, same term, group_work. Output says yes, Registrar says no (10 Individual Projects/Papers).
- GSBGID 502, syllabus, same term, group_work. Output says yes, Registrar says no (2 Individual Projects/Papers).
- OB 374, syllabus, same term, group_work. Output says yes, Registrar says no (1 Individual Project/Paper).
- STRAMGT 523, syllabus, same term, group_work. Output says yes, Registrar says no (2 Individual Projects/Papers).
- OB 301, syllabus, other 2026-27 term, midterm. Output says yes, Registrar says no (No Exam).
- GSBGEN 307, syllabus, other 2026-27 term, group_work. Output says yes, Registrar says no (10 Individual Projects/Papers).
- GSBGEN 514, syllabus, other 2026-27 term, group_work. Output says yes, Registrar says no (1 Individual Project/Paper).
- GSBGEN 531, syllabus, other 2026-27 term, group_work. Output says yes, Registrar says no (2 Individual Projects/Papers).
- OB 345, syllabus, other 2026-27 term, group_work. Output says yes, Registrar says no (1 Individual Project/Paper).
- OB 363, syllabus, other 2026-27 term, group_work. Output says yes, Registrar says no (1 Individual Project/Paper).
- OB 375, syllabus, other 2026-27 term, group_work. Output says yes, Registrar says no (7 Individual Projects/Papers).
- STRAMGT 516, syllabus, other 2026-27 term, group_work. Output says yes, Registrar says no (3 Individual Projects/Papers).
- STRAMGT 549, syllabus, other 2026-27 term, group_work. Output says yes, Registrar says no (1 Individual Project/Paper).
- STRAMGT 574, syllabus, other 2026-27 term, group_work. Output says yes, Registrar says no (1 Individual Project/Paper).

## Golden set

12 courses with labels drafted by an AI agent from the source text. 0 have been checked by the module owner so far. Accuracy counts any accepted value, strict accuracy only the preferred one.

| Field | Correct | Accuracy | Strict |
|---|---|---|---|
| All syllabus facts | 82/84 | 98% | 96% |
| All comment properties | 106/110 | 96% | 85% |
| comments.attendance_strict | 11/11 | 100% | 91% |
| comments.case_method | 11/11 | 100% | 73% |
| comments.cold_calling | 11/11 | 100% | 91% |
| comments.final_exam | 11/11 | 100% | 91% |
| comments.group_projects | 10/11 | 91% | 91% |
| comments.guest_speakers | 11/11 | 100% | 100% |
| comments.heavy_reading | 9/11 | 82% | 55% |
| comments.midterm | 11/11 | 100% | 100% |
| comments.practical_skills | 11/11 | 100% | 82% |
| comments.quantitative | 10/11 | 91% | 73% |
| syllabus.ai_policy.stance | 12/12 | 100% | 100% |
| syllabus.cold_calling.status | 12/12 | 100% | 100% |
| syllabus.final_exam | 12/12 | 100% | 100% |
| syllabus.group_work | 11/12 | 92% | 92% |
| syllabus.midterm | 12/12 | 100% | 100% |
| syllabus.participation_pct | 12/12 | 100% | 100% |
| syllabus.reading_load | 11/12 | 92% | 83% |

Each miss is listed below.

- OIT 274 syllabus.reading_load is 'moderate', the label accepts ['unclear', 'light'] (low confidence).
- MKTG 535 comments.heavy_reading is 'yes', the label accepts ['mixed', 'no'] (low confidence).
- OB 374 syllabus.group_work is 'yes', the label accepts ['no'] (low confidence).
- GSBGEN 334 comments.group_projects is 'yes', the label accepts ['unclear', 'no'] (low confidence).
- STRAMGT 354 comments.quantitative is 'mixed', the label accepts ['unclear', 'no'] (low confidence).
- HRMGT 212 comments.heavy_reading is 'mixed', the label accepts ['no', 'unclear'] (medium confidence).

## LLM judge

Run on 2026-11-11 with effort medium and seed 193: 16 Claude calls, 0 failed, 2.0 minutes of wall time. Carried over from judge-2026-11-11.json.

| Pipeline | Courses | Claims | Supported | Unsupported | Contradicted | Faithfulness |
|---|---|---|---|---|---|---|
| insights | 8 | 287 | 268 | 19 | 0 | 93% |
| syllabi | 8 | 175 | 169 | 6 | 0 | 97% |

The judge flagged these claims in insights, with its reason.

- GSBGEN 348 key_insights[0] (unsupported). Only three comments explicitly recommend, two don't. Four 5/5/5 ratings is accurate.
- GSBGEN 348 tips[2] (unsupported). Only one student called the workload manageable, 'light' and 'students say' overstate it.
- GSBGEN 508 key_insights[0] (unsupported). Only around seven comments say 'one of the best', not nearly every comment. Only two say rank it first.
- GSBGEN 508 instructor_notes[0] (unsupported). Comments don't say she coaches one-on-one, only two say to take a class with her.
- GSBGID 314 summary (unsupported). All gave 5/5, but only two comments explicitly recommend the course.
- GSBGID 314 tips[1] (unsupported). Only one comment mentions tailoring, presented as what students generally say.
- GSBGID 314 property.case_method (unsupported). A seminar with guest speakers doesn't conflict with case discussion, no real disagreement.
- GSBGID 314 instructor_notes[0] (unsupported). No comment says she brings in the guest speakers, the rest is supported.
- OB 363 summary (unsupported). Only a handful of comments call it one of their best GSB classes, 'most' overstates it.
- OIT 282 key_insights[2] (unsupported). One student's view, that comment ties the range to prep, not a weekly total, and another calls the cadence predictable.
- OIT 282 key_insights[3] (unsupported). Only one or two comments mention enough support, 'most' is overstated.
- OIT 282 cons[0] (unsupported). Only one comment says it's hard to predict, another calls the cadence flat and predictable.
- POLECON 342 cons[0] (unsupported). Only one comment calls it slow and similar week after week, so 'some' overstates it.
- POLECON 342 cons[1] (unsupported). Only one comment wished for deeper discussion and more active debate.
- POLECON 342 cons[3] (unsupported). Only one of the two lower-rated comments ties value to engagement.
- POLECON 342 property.guest_speakers (unsupported). About a third of comments mention speakers, not nearly every one, the sit-in format comes from one comment.
- POLECON 342 property.practical_skills (unsupported). No comment disputes practicality, so there's no real disagreement for 'mixed'.
- POLECON 342 instructor_notes[0] (unsupported). Only one student wished for deeper debate and longer silences, not a couple.
- POLECON 231 tips[2] (unsupported). Shorter version suggested for the uninterested, nobody ties it to a strong politics background.

The judge flagged these claims in syllabi, with its reason.

- GSBGEN 497 prep_note (unsupported). Only about 6 of 19 sessions list pre-work, so 'most' is not backed.
- GSBGEN 595 reading_load (unsupported). Syllabus does not describe how heavy the reading is, 'moderate' is an inference.
- POLECON 383 prep_note (unsupported). Only 9 of 20 sessions list a reading or video, discussion questions appear only for Session 3.
- STRAMGT 357 summary (unsupported). Syllabus says vignettes in 'most classes', last lecture has no protagonist, so 'each session' overstates.
- STRAMGT 357 assignments[0] (unsupported). Paper 1 topic matches, but syllabus never says it is individual.
- STRAMGT 512 learning_goals[3] (unsupported). Syllabus lists only three objectives, governance across systems is not a stated learning goal.

The claim texts are in the JSON report.


# PIGD — School of Biodiversity: Requirements

Source: *School Of Biodiversity Website Development* (PIGD Word document).
This is the working summary; the Word document remains authoritative.

## Programme facts

- Duration: **9 months**, one **live online class per month** (Google Meet).
- Assessments: **Month 3** (first), **Month 6** (second), **Month 9** (final examination).
- Registration window: **3 weeks**, with countdown, auto-close, and admin reopen.
- Cohorts: e.g. `C2027`. Student registration ID format configurable, e.g. `SOB/C2027/014`.
- WhatsApp community per cohort.

## Phase 1 — Public SoB page

Sections: about, programme objectives, who can apply, admission requirements, duration (9 months),
programme structure & modules, how it works, application/registration link, registration deadline +
countdown, FAQ, contact. Prominent **Apply Now**. Clear registration status (open / closed / under
review).

## Phase 2 — Online application

Fields: full name, date of birth, country, city, email, phone, WhatsApp number, reason for applying,
educational qualification, O'Level certificate upload, passport photograph upload.

Rules:
- Eligibility shown before submit: O'Level certificate, stable internet, passport photo.
- Accuracy confirmation + consent to process data (required checkbox).
- Mandatory fields enforced; email validated; phone with country code; uploads restricted by type/size.
- Duplicate applications flagged by email.
- Successful submission returns an **application reference number**.
- Registration auto-closes at deadline; reminders to prospects; admins can reopen.

## Phase 3 — Automated emails (all templates admin-editable)

1. **Application Received** — immediately: confirmation, reference number, review note, decision ETA.
2. **Admission Confirmation** — on approval: congrats, student registration ID, portal link,
   account activation instructions, WhatsApp group link, commencement info.
3. **Unsuccessful Application** — polite outcome.
4. **Class Reminders** — before scheduled classes (3 days, 1 day, 1 hour).
5. **Assessment/Examination Reminders** — before quarterly assessments and final exam.
Plus: assignment reminders, schedule-change notices, announcements. Programme timezone respected.

## Phase 4 — Student registration & login

- Unique student ID auto-generated, no collisions, configurable format per cohort.
- Secure activation link after admission; set password or magic link; **never email plain-text passwords**.
- Student dashboard: name, reg ID, photo, email, programme status, duration, modules, academic
  calendar, upcoming live classes + links, assignments, assessment schedule, attendance, exam info,
  WhatsApp group link, announcements.
- Students can only access their own records.

## Phase 5 — Academic management

Modules with: number, title, description, learning objectives, facilitator, scheme of work, class
date, live session link, learning materials, assignments, assessment info. Admin can add/edit/reorder
modules and upload schemes of work (topics, outcomes, materials, dates) visible to students and
facilitators.

Academic calendar: monthly live class dates/times, facilitator assignment, Meet links, reschedule +
notify students. Visible on student dashboard.

## Phase 6 — Attendance

- Check-in button unlocks ~**10 minutes before scheduled class end**.
- Records student reg ID, class, date, check-in time into central DB automatically.
- No repeat check-in for the same session.
- Admins view attendance per class/student and can correct records (audited).

## Phase 7 — Assessments & examination

- Objective (MCQ) assessments in months 3, 6, 9. Final exam is comprehensive.
- Admin builder: questions, options, correct answers, marks, duration, open/close window, publish,
  view submissions, auto-grade objective questions, generate results.
- Students: view upcoming, take when open, submit online, view results when released.
- Store first assessment, second assessment, final exam, attendance, assignment performance,
  overall performance. Pass mark + certificate eligibility set before programme starts.

## WhatsApp community

Official group per cohort; link in admission email + student dashboard. Supports announcements,
assignments, discussions, resources, engagement, reminders.

## Phase 8 — Automated reminders & notifications

Class (3 days / 1 day / 1 hour), new assignment, assignment deadline, quarterly assessments, final
exam, announcements, schedule changes. All in programme timezone.

## Phase 9 — Graduation & certificates

- Identify students meeting graduation requirements.
- Awards: Best Participating Student, Best Attendance, Best Facilitator.
- Certificates contain: full name, reg ID, programme name, completion date, PIGD branding,
  certificate verification number. Public verification page.

## Website publication & reporting

News section for comms team: commencement, monthly highlights, facilitator profiles, student
achievements, photos, graduation announcements, awards, completion reports. Admin publishes without
developer involvement. **Consent required** for public student photos/testimonials/data.

## Technical & security

Mobile-friendly; integrated into PIGD site; secure logins; encrypted/secured student records;
role-based access; protected uploads; regular backups; capacity for expected applicants/students;
tested emails; fast on slow connections; privacy/data protection; audit logs for admin actions.

## Final testing (definition of launch)

End-to-end: application → uploads → receipt email → admin review → selection email → unique ID →
activation/login → dashboard → modules → attendance check-in → assignment submission → objective
assessment + auto-grading → reminders → WhatsApp links → certificate generation + verification →
news publishing → mobile & desktop → permissions & data protection.

## Deliverables

Upgraded public SoB section; application/registration system; admin dashboard; review & selection;
automated emails; ID generation; secure student portal; module & scheme-of-work management; attendance;
assignments; assessments & exams; reminders; WhatsApp integration; graduation & certificates;
certificate verification; news management; user guide + admin training.

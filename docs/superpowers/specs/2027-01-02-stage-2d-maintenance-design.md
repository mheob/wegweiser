# Stage 2d: Maintenance – Design

Status: 2027-01-02, waiting for Alex's approval. Written in a brainstorming with Alex for the stage 2d epic (#169). Points marked **(Alex)** are Alex's decisions; everything else is the builder's call and can be corrected when Alex reviews this document. The main design is `2026-12-01-wegweiser-design.md` (the spec); this document details its stage 2 and builds on the designs of 2a, 2b and 2c.

## 1. Intent

Nobody on the board documents maintenance today, and that has to change **(Alex)**. The property management (HV) is responsible for it and keeps its own official tool **(Alex)**. This app is the board's aid: it shows whether every maintenance and check was done, and it helps to plan ahead, for example to announce in time that one of the two lifts will be out of service **(Alex)**.

## 2. Goals, non-goals, anti-goals

**Goals**
- One permanent entry per maintenance, with an interval and a next date **(Alex)**.
- A log of every execution, with the contractor's report if there is one **(Alex)**.
- Internal checks belong here too: the visual inspection of the grounds (weekly by the house staff, quarterly by the HV), exercises of the lift attendants and similar **(Alex)**.
- Outages are known early enough to announce them **(Alex)**.
- A yearly evaluation: what was due, what was done, where a report is missing **(Alex)**.

**Non-goals (2d)**
- Access for the house staff to record checks themselves: later, #223 **(Alex)**.
- Access for the HV. It is invited after stage 3; what it may see here is decided then.
- Sending or printing the notices themselves. The board announces outside the app.
- Costs and contracts of a maintenance, meter readings, checklists with single points, QR codes at the installations.
- Suggesting legal intervals. The HV names the interval of each installation.
- A calendar view; stage 3 brings the calendar and can show these dates.

**Anti-goals**
- The app looks like the official proof. It is a control list; the originals stay with the HV.
- "The HV says it is done" looks the same as "we have seen the report".
- The weekly check buries everything else, in the list or in the mailbox.

## 3. Approaches

- *An own area "Wartung", sharing code with the tasks where it fits (files, editor, comments, people, providers, reminders).* Overview, log and evaluation are in one place and can speak the language of maintenance. **Chosen (Alex).**
- *Recurring tasks in the project "Wartung".* Less to build, but a completed task is not a log, outages and weekly checks do not fit, and the evaluation would have to be pieced together.

## 4. Entry

| Field | Rule |
|---|---|
| Name | required, such as "Wartung Aufzug 1" |
| Installation or place | required; typing suggests those in use, a new one is simply typed. Groups the list |
| Kind | maintenance, inspection (by an approved body) or own check |
| Carried out by | a provider from the list, or HV, house staff, lift attendants or board |
| Interval | every n weeks, months or years, or once |
| Next date | required; one concrete date ("due by"). For "every week" the first week to be checked instead, which may lie in the past |
| Responsible | any number of people with the role Beirat; without one, all of them count |
| Report expected | yes or no; preset to yes for maintenance and inspection |
| Outage expected | yes or no; if yes, how many days ahead it must be announced (preset 7) |
| Note | formatted text, optional |

- Each installation has its own entries: two lifts are two entries, and maintenance and inspection of one lift are two as well.
- A maintenance without repetition is an entry with the interval "once". It ends by itself when it is done.
- An entry no longer needed is ended, not deleted: no new dates, its log stays, and it can be resumed. An entry without any log can be deleted, for mistakes.

## 5. Dates and log

Each due date of an entry goes through these states, always shown with icon and word:

1. **Open:** due by a date, no appointment yet.
2. **Appointment set:** day, optional time. The due date stays as it is.
3. **Done according to the HV:** day, result, no report seen. If no report is expected, this state is simply called "Done" and is final.
4. **Report seen:** someone from the board has seen the report. Uploading it is possible but not required, since the original stays with the HV.

Or **dropped**, with a required reason.

- Result: "no findings" or "defect found", plus an optional note and files. Optional too: the names of those who took part, for example in an exercise.
- **Next date:** the due dates of an entry follow a fixed rhythm, so they do not drift. When something is done or dropped, the app suggests the first date of the rhythm that is after both the due date and the day it was done. The person can change it before saving; the rhythm then continues from the new date. There is only ever one open date per entry (except section 6).
- **Skipped dates:** if the rhythm has passed further dates meanwhile, these are recorded as "not done". Example: a quarterly inspection due on 31 March is done on 15 October. March is done late, June and September are not done, the next one is due on 31 December.
- **Moving a due date** is possible. The original date is kept and stays the one that counts in the evaluation.
- Past executions can be added later, so the log does not have to start empty. The day it was done also counts as the due date unless the person enters another one. They cause no reminders.
- **Defect:** "Create task" opens a new task in a project of the person's choice where they have `write`, with a suggested name. Both link to each other; the task shows the link only to people who may see the maintenance area. The entry shows whether the task is done.
- **Outage:** from when to when, and what does not work. "Announced on" is ticked off by a person. The latest day for it is calculated from the start of the outage; if only the appointment is known, from that. The tick belongs to that one start: if it moves to another day, the app says that the outage must be announced again and removes the tick.
- Logs can be corrected. A simple history shows who changed what and when, without names of participants.

## 6. Weekly checks

- An entry with the interval "every week" has no single dates. Its page shows the calendar weeks of a year (Monday to Sunday) as one row, each confirmed, missing or dropped.
- The house staff ticks and signs a paper list. About once a month someone from the board uploads a photo of it and confirms the weeks in one step **(Alex)**. Weeks with a defect are marked there and get a note; the photo belongs to all weeks confirmed with it. The photo is optional for the app.
- In the overview it is a single line, such as "49 of 52 weeks, missing: 12, 30, 31".
- Until the 10th of the next month an unconfirmed week is "not entered yet", which is neutral. From then on it is missing; the missing weeks of an entry appear as one line among the things to do and cause one reminder per month. A week belongs to the month its Sunday is in.
- Every other interval, two weeks included, works with single dates as in section 5.

## 7. Overview

The page "Wartung" in the sidebar. What needs someone comes first, then what is ahead, then the rest by installation:

```
Zu tun
  ! Überfällig      Sichtprüfung Gelände (HV)   fällig bis 31.03.   nachfragen
  ! Ankündigen      Wartung Aufzug 2            Ausfall 14.04.      bis 07.04.
  ? Bericht fehlt   Wartung Aufzug 1            erledigt 03.03.
Nächste 90 Tage
    Termin steht    Prüfung Aufzug 1            12.05., 9 Uhr
    Offen           Wartung Lüftung             fällig bis 31.05.
Wöchentlich
    Sichtprüfung Gelände (Hauspersonal)         12 von 13 Wochen, es fehlt KW 9
Alle nach Anlage ...
```

- Filters by kind and by who carries it out; a switch for ended entries. On narrow screens the lines stack.
- The start page gets a card with the next five points that need someone, and "see more". The tab bar on narrow screens has no room; there the card leads to the page, and it is shown even when nothing is open.
- A provider's page lists its maintenance entries as well, for people who may see them.

## 8. Reminders

They follow each person's setting (immediate, digest, off), go to the responsible people, and name the entry and link only. Each is sent once per date, with the existing morning job. One that comes up too late, such as an appointment in three days with seven days to announce it, is sent the next morning:

| When | Applies to |
|---|---|
| 30 days before the due date, no appointment yet | providers and HV, intervals of three months or more, and "once" |
| On the last day to announce an outage, and not announced | entries with an outage |
| On the day after the due date, not done | all with single dates |
| 30 days after it was done, report not seen | entries that expect a report |
| On the 10th, weeks of the previous month missing | weekly checks |

## 9. Yearly evaluation

- One page per year. Each entry is one row: due, done on time, done late, not done, dropped, report missing, defects and how many of their tasks are still open. Above it the totals; a click on a number shows the dates behind it.
- A date belongs to the year it was due in, a week to the year of its calendar week. Dates of the running year that are not due yet are shown as "ahead", calculated from the rhythm, not as missing.
- A moved date counts in the year of its original due date, and "on time" is measured against that date too. It is marked as postponed, so nothing looks better by moving it.
- The page prints well (also to PDF through the browser), for example for a board meeting.

## 10. Cross-cutting

- **Rights:** a new app permission for the area, held by the role Beirat only. As with amounts, being an admin alone is not enough. Every route checks it on the server; tests cover no session, wrong role, and that neither entries nor files leak through tasks, provider pages or reminders.
- **Files:** same types, size limit, storage and download rules as 2b.
- **Comments:** an entry can be commented like a task; the responsible people and everyone who commented before hear about it.
- **Retention:** files and names of participants are deleted ten years after the execution they belong to (for a photo of several weeks: the latest week). Dates and results stay. This settles #50 for maintenance files only.
- **Data protection:** the paper lists carry names and signatures of the house staff. For weekly checks the app does not ask for their names, and the help advises to sign with initials.
- **Help:** guides for entries and log, weekly checks and the evaluation; glossary terms; hints at "done according to the HV" and "report seen"; the tour names the page.
- **Texts, accessibility, tests:** as `docs/agents/i18n.md`, `ui.md` and `testing.md` require. Confirming weeks works without a mouse.

## 11. Delivery

Three plans, each with its own issue and pull request:

1. **2d-1** Entries, dates, log with files, outages, overview, retention.
2. **2d-2** Weekly checks, reminders, card on the start page.
3. **2d-3** Yearly evaluation, tasks from defects, comments, entries on the provider's page.

Each can go live on its own. Until 2d-2 is live, "every week" cannot be chosen. The board enters the installations by hand, with the intervals the HV names.

## 12. Left to the builder

Schema and migrations, API shape, Angular structure, how files and comments are shared with the tasks, length limits, wording.

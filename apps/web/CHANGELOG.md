# @wegweiser/web

## 0.1.0

### Minor Changes

- [#196](https://github.com/mheob/wegweiser/pull/196) ([@mheob](https://github.com/mheob)): People can attach files to tasks and sub-tasks. Files are deleted automatically ten years after their task was completed.

- [#177](https://github.com/mheob/wegweiser/pull/177) ([@mheob](https://github.com/mheob)): A project can be shown as a board, and tasks can be moved by dragging, in the list and on the board. "Meine Aufgaben" lists the open tasks of a person across all projects, and the start page shows the next ones and the projects in cards. People get an e-mail when someone makes them responsible for a task, and on the day an open task of theirs is due.

- [#217](https://github.com/mheob/wegweiser/pull/217) ([@mheob](https://github.com/mheob)): The list of a project shows its custom fields as columns, and everyone chooses which ones. List and board can be sorted and filtered by these fields. A filter also finds sub-tasks and names them under their task. Columns and sorting are remembered on the device, filters end when the app is loaded again. Amounts stay visible to the advisory board and the property management only.

- [#192](https://github.com/mheob/wegweiser/pull/192) ([@mheob](https://github.com/mheob)): Tasks and sub-tasks have comments, and comments and task descriptions can be formatted: a heading, lists, emphasis, links, quotes and code. A new comment sends an e-mail to those responsible, those involved and those who have commented.

- [#177](https://github.com/mheob/wegweiser/pull/177) ([@mheob](https://github.com/mheob)): A task or sub-task can be duplicated from its panel, together with its description, priority, people and sub-tasks.

- [#214](https://github.com/mheob/wegweiser/pull/214) ([@mheob](https://github.com/mheob)): A project can have its own fields for its tasks: text, number, amount, date, choice, person and service provider. Only the advisory board and the property management see amounts and the contact details of a company, and the page of a company lists the tasks that name it.

- [#120](https://github.com/mheob/wegweiser/pull/120) ([@mheob](https://github.com/mheob)): Move the app into the dashboard frame: grouped sidebar that collapses, top bar with large text and theme, page heads, and a tab bar that stays at the bottom of the screen on narrow screens

- [#117](https://github.com/mheob/wegweiser/pull/117) ([@mheob](https://github.com/mheob)): Address everyone with du, in the app and in the access mails

- [#156](https://github.com/mheob/wegweiser/pull/156) ([@mheob](https://github.com/mheob)): The introduction after the first sign-in is now a guided tour on the real interface: it highlights the navigation, help and settings one after another and explains each in a sentence. Everyone sees it once, also people who saw the welcome dialog, and can start it again from the help page.

- [#144](https://github.com/mheob/wegweiser/pull/144) ([@mheob](https://github.com/mheob)): Add a help area with step-by-step guides, a glossary and a contact block. The sign-in guides open without signing in, and the API serves the contact address on its own public route

- [#158](https://github.com/mheob/wegweiser/pull/158) ([@mheob](https://github.com/mheob)): Add audit history, e-mail notifications, scheduled jobs and retention

- [#154](https://github.com/mheob/wegweiser/pull/154) ([@mheob](https://github.com/mheob)): Explain terms on the sign-in, setup, security and people pages with an info-i hint that links to the matching guide

- [#227](https://github.com/mheob/wegweiser/pull/227) ([@mheob](https://github.com/mheob)): The advisory board keeps one lasting entry for every maintenance, inspection and own check, sees what needs someone and logs every execution with result, report, files and outage. Files and names of participants are deleted automatically ten years after the execution. The guided tour and the help explain the new area.

- [#105](https://github.com/mheob/wegweiser/pull/105) ([@mheob](https://github.com/mheob)): Add a language per person, with German as the source language and translated texts and access mails

- [#107](https://github.com/mheob/wegweiser/pull/107) ([@mheob](https://github.com/mheob)): Offer English next to German, with a language switch on the sign-in, invitation and setup pages

- [#175](https://github.com/mheob/wegweiser/pull/175) ([@mheob](https://github.com/mheob)): Add projects with rights and sections, tasks and sub-tasks in a list view and a task panel, a project settings page, and the help for them

- [#207](https://github.com/mheob/wegweiser/pull/207) ([@mheob](https://github.com/mheob)): The advisory board and the property management keep one shared list of service providers with their trades and contacts, and find a company by name, trade or contact. Companies no longer used can be archived; their contact details are deleted automatically three years later. The guided tour and the help explain the list.

- [#92](https://github.com/mheob/wegweiser/pull/92) ([@mheob](https://github.com/mheob)): Add sign-in, invitations and roles

- [#221](https://github.com/mheob/wegweiser/pull/221) ([@mheob](https://github.com/mheob)): Remove the choice between two text sizes. The app has one text size (17 px); a larger browser font still applies.

- [#84](https://github.com/mheob/wegweiser/pull/84) ([@mheob](https://github.com/mheob)): Add the app skeleton

- [#197](https://github.com/mheob/wegweiser/pull/197) ([@mheob](https://github.com/mheob)): Attaching files works in production: they are stored in a private store in Frankfurt and can be downloaded only through the app.

- [#148](https://github.com/mheob/wegweiser/pull/148) ([@mheob](https://github.com/mheob)): Welcome new people with a short introduction after their first sign-in, which can be opened again from the help

### Patch Changes

- [#163](https://github.com/mheob/wegweiser/pull/163) ([@mheob](https://github.com/mheob)): Screen readers announce the result of an action on the security and people pages, and the focus lands on the result instead of getting lost.

- [#222](https://github.com/mheob/wegweiser/pull/222) ([@mheob](https://github.com/mheob)): When a project is archived or you lose the right to edit while you type in a task, nothing half-typed is saved any more: the text stays on the page. Long numbers and amounts stay on one line in the list. The keyboard keeps its place when someone else changes the order of the fields, and the buttons that move an entry wait for the new order.

- [#198](https://github.com/mheob/wegweiser/pull/198) ([@mheob](https://github.com/mheob)): Attaching many files at once is steadier: three are uploaded at a time. After a lost connection the app says that it is unclear whether a file is attached, and removing the message never deletes an attached file.

- [#180](https://github.com/mheob/wegweiser/pull/180) ([@mheob](https://github.com/mheob)): Update Better Auth, NestJS, intl-messageformat and the build tooling to their latest releases

- [#116](https://github.com/mheob/wegweiser/pull/116) ([@mheob](https://github.com/mheob)): Adopt the design system of 2026-12-19: quieter tables, rounder cards and two new icons.

- [#140](https://github.com/mheob/wegweiser/pull/140) ([@mheob](https://github.com/mheob)): Leave a little room around the focus ring when the focused element scrolls in below the top bar or above the tab bar, and stop following the device theme once the app is closed.

- [#183](https://github.com/mheob/wegweiser/pull/183) ([@mheob](https://github.com/mheob)): The footer stays at the bottom edge of the screen on short pages.

- [#147](https://github.com/mheob/wegweiser/pull/147) ([@mheob](https://github.com/mheob)): Show screenshots in five help guides.

- [#177](https://github.com/mheob/wegweiser/pull/177) ([@mheob](https://github.com/mheob)): The app starts with less to load: pages load when they are opened. A tab that was open during a deployment reloads itself once when a page file is gone.

- [#199](https://github.com/mheob/wegweiser/pull/199) ([@mheob](https://github.com/mheob)): The app starts with less to load: the texts of the guides and the glossary come with the help pages.

- [#136](https://github.com/mheob/wegweiser/pull/136) ([@mheob](https://github.com/mheob)): Keep the overview's lead to one sentence: "Hallo {first name}, hier entstehen bald Aufgaben, Termine und Sitzungen."

- [#137](https://github.com/mheob/wegweiser/pull/137) ([@mheob](https://github.com/mheob)): Update Angular, NestJS and the Node image to their latest patch releases

- [#208](https://github.com/mheob/wegweiser/pull/208) ([@mheob](https://github.com/mheob)): Phone numbers are saved in the international notation, for example `+49 30 1234567`, whatever way they are typed; numbers without a country code count as German. The forms say so and point out a number that has no such notation. Numbers saved before are converted.

- [#209](https://github.com/mheob/wegweiser/pull/209) ([@mheob](https://github.com/mheob)): Service providers accept e-mail addresses with an umlaut in the domain. The spelling of a trade that several companies share can be corrected: it then changes for all of them.

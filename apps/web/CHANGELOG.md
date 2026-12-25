# @wegweiser/web

## 0.1.0

### Minor Changes

- [#120](https://github.com/mheob/wegweiser/pull/120) ([@mheob](https://github.com/mheob)): Move the app into the dashboard frame: grouped sidebar that collapses, top bar with large text and theme, page heads, and a tab bar that stays at the bottom of the screen on narrow screens

- [#117](https://github.com/mheob/wegweiser/pull/117) ([@mheob](https://github.com/mheob)): Address everyone with du, in the app and in the access mails

- [#156](https://github.com/mheob/wegweiser/pull/156) ([@mheob](https://github.com/mheob)): The introduction after the first sign-in is now a guided tour on the real interface: it highlights the navigation, help and settings one after another and explains each in a sentence. Everyone sees it once, also people who saw the welcome dialog, and can start it again from the help page.

- [#144](https://github.com/mheob/wegweiser/pull/144) ([@mheob](https://github.com/mheob)): Add a help area with step-by-step guides, a glossary and a contact block. The sign-in guides open without signing in, and the API serves the contact address on its own public route

- [#158](https://github.com/mheob/wegweiser/pull/158) ([@mheob](https://github.com/mheob)): Add audit history, e-mail notifications, scheduled jobs and retention

- [#154](https://github.com/mheob/wegweiser/pull/154) ([@mheob](https://github.com/mheob)): Explain terms on the sign-in, setup, security and people pages with an info-i hint that links to the matching guide

- [#105](https://github.com/mheob/wegweiser/pull/105) ([@mheob](https://github.com/mheob)): Add a language per person, with German as the source language and translated texts and access mails

- [#107](https://github.com/mheob/wegweiser/pull/107) ([@mheob](https://github.com/mheob)): Offer English next to German, with a language switch on the sign-in, invitation and setup pages

- [#92](https://github.com/mheob/wegweiser/pull/92) ([@mheob](https://github.com/mheob)): Add sign-in, invitations and roles

- [#84](https://github.com/mheob/wegweiser/pull/84) ([@mheob](https://github.com/mheob)): Add the app skeleton

- [#148](https://github.com/mheob/wegweiser/pull/148) ([@mheob](https://github.com/mheob)): Welcome new people with a short introduction after their first sign-in, which can be opened again from the help

### Patch Changes

- [#163](https://github.com/mheob/wegweiser/pull/163) ([@mheob](https://github.com/mheob)): Screen readers announce the result of an action on the security and people pages, and the focus lands on the result instead of getting lost.

- [#116](https://github.com/mheob/wegweiser/pull/116) ([@mheob](https://github.com/mheob)): Adopt the design system of 2026-12-19: quieter tables, rounder cards and two new icons.

- [#140](https://github.com/mheob/wegweiser/pull/140) ([@mheob](https://github.com/mheob)): Leave a little room around the focus ring when the focused element scrolls in below the top bar or above the tab bar, and stop following the device theme once the app is closed.

- [#147](https://github.com/mheob/wegweiser/pull/147) ([@mheob](https://github.com/mheob)): Show screenshots in five help guides.

- [#136](https://github.com/mheob/wegweiser/pull/136) ([@mheob](https://github.com/mheob)): Keep the overview's lead to one sentence: "Hallo {first name}, hier entstehen bald Aufgaben, Termine und Sitzungen."

- [#137](https://github.com/mheob/wegweiser/pull/137) ([@mheob](https://github.com/mheob)): Update Angular, NestJS and the Node image to their latest patch releases

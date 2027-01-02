import type { Messages } from '#/i18n/translator';

export const help = {
	'help.contact.heading': 'Contact for problems',
	'help.contact.link': 'Write to {email}',
	'help.contact.text':
		'If you get stuck, write to us. Tell us which page you are on and what you have already tried.',
	'help.contact.unavailable':
		'The contact address could not be loaded. Please ask someone from the advisory board.',
	'help.contact.warning':
		'Never give anyone your password, a code from the authenticator app or a link from an invitation, not even us.',
	'help.glossary.authenticator.term': 'Authenticator app',
	'help.glossary.authenticator.text':
		'An app on your phone that shows a new six-digit code every 30 seconds. The code proves that it is you.',
	'help.glossary.board.term': 'Advisory board (Beirat)',
	'help.glossary.board.text':
		'The Verwaltungsbeirat. It supports and checks the property management and represents the owners towards it.',
	'help.glossary.calendarWeek.term': 'Calendar week',
	'help.glossary.calendarWeek.text':
		'A week from Monday to Sunday with its number in the year. Week 1 is the week with 4 January in it. A year has 52 or 53 calendar weeks.',
	'help.glossary.customField.term': 'Custom field',
	'help.glossary.customField.text':
		'Something a project also records in its tasks, for example the costs or the company that does the work. Every project has its own fields.',
	'help.glossary.deletedPerson.term': 'Deleted person',
	'help.glossary.deletedPerson.text':
		'The name the history shows for a person whose personal data has been deleted. Who it was can no longer be looked up in WEGweiser.',
	'help.glossary.history.term': 'Rights history',
	'help.glossary.history.text':
		'A list of all invitations and changes to roles and access. It shows who changed what and when, and nobody can change it afterwards.',
	'help.glossary.inspection.term': 'Inspection by an approved body',
	'help.glossary.inspection.text':
		'An examination by an approved body, for example the main inspection of a lift.',
	'help.glossary.interval.term': 'Repetition',
	'help.glossary.interval.text':
		'How often something comes back, for example every 3 months or every year. From it WEGweiser suggests the next date.',
	'help.glossary.involved.term': 'Involved',
	'help.glossary.involved.text': 'People who help with a task without being responsible for it.',
	'help.glossary.maintenance.term': 'Maintenance',
	'help.glossary.maintenance.text':
		'Regular work on an installation so that it runs safely, for example on a lift or the heating.',
	'help.glossary.ownCheck.term': 'Own check',
	'help.glossary.ownCheck.text':
		'A check that you or the house do yourselves, for example a look at the emergency lighting.',
	'help.glossary.passkey.term': 'Passkey',
	'help.glossary.passkey.text':
		'A way to sign in without a password. You confirm on your device with your fingerprint, your face or the PIN of the device.',
	'help.glossary.project.term': 'Project',
	'help.glossary.project.text':
		'A plan with its own tasks, for example a roof repair. Each project sets who may see and change it.',
	'help.glossary.propertyManagement.term': 'Property management (HV)',
	'help.glossary.propertyManagement.text':
		'The company that manages the building for the owners, for example pays invoices and prepares meetings.',
	'help.glossary.responsible.term': 'Responsible',
	'help.glossary.responsible.text':
		'The person or role that takes care of a task. With "Only mine" and under "My tasks" you see the tasks that you or one of your roles are responsible for.',
	'help.glossary.section.term': 'Section',
	'help.glossary.section.text':
		'A group of tasks in a project, for example "To do" or "In progress". A new project has three sections.',
	'help.glossary.serviceProvider.term': 'Service provider',
	'help.glossary.serviceProvider.text':
		'A company that works for the owners, for example a roofer or a cleaning service.',
	'help.glossary.trade.term': 'Trade',
	'help.glossary.trade.text':
		'What a company specializes in, for example heating, plumbing or gardening. A company can have several trades.',
	'help.glossary.weg.term': 'WEG',
	'help.glossary.weg.text':
		'The Wohnungseigentümergemeinschaft, the community of everyone who owns a flat in the building.',
	'help.guide.adminDeleteData.lead':
		'When a person is no longer involved, you delete their personal data.',
	'help.guide.adminDeleteData.step1.text':
		'Open "People". If the person is still active, choose "Deactivate" first.',
	'help.guide.adminDeleteData.step2.text':
		'Choose "Delete personal data" next to the deactivated person.',
	'help.guide.adminDeleteData.step3.text':
		'Enter the reason, for example "Deletion request of 3 February 2027". It will be in the history, so do not write any names into it.',
	'help.guide.adminDeleteData.step4.text':
		'Choose "Delete for good". This cannot be undone. Anyone who has been deactivated for 3 years is deleted automatically.',
	'help.guide.adminDeleteData.title': 'Delete personal data',
	'help.guide.adminHistory.lead':
		'The history shows who invited whom and who changed roles or access.',
	'help.guide.adminHistory.step1.text':
		'Open "People" in the navigation and choose "Rights history".',
	'help.guide.adminHistory.step2.alt':
		'The "Rights history" page with a table: time, who, what, whom it is about and the reason.',
	'help.guide.adminHistory.step2.text':
		'The newest entry is at the top. "WEGweiser (automatic)" is shown where the app itself changed something.',
	'help.guide.adminHistory.step3.text':
		'Choose "Load older entries" to go further back. When there is nothing older, the button is not there.',
	'help.guide.adminHistory.title': 'View the rights history',
	'help.guide.adminInvite.lead': 'How to invite a person and hand over the link.',
	'help.guide.adminInvite.step1.alt': 'The "People" page with the button "Invite person".',
	'help.guide.adminInvite.step1.text':
		'Open "People" in the navigation and choose "Invite person".',
	'help.guide.adminInvite.step2.text':
		'Enter the name and e-mail address, pick at least one role and choose "Invite".',
	'help.guide.adminInvite.step3.text':
		'A link for the person appears. It works only once and is valid for 7 days. Choose "Copy link".',
	'help.guide.adminInvite.step4.text':
		'Give the link only to the invited person, in a way only they read. If WEGweiser has already sent the link by e-mail, the page says so. Then you do not need to pass anything on.',
	'help.guide.adminInvite.title': 'Invite a person',
	'help.guide.adminResetAccess.lead': 'When someone can no longer get in, you reset their access.',
	'help.guide.adminResetAccess.step1.text':
		'Open "People" and choose "Reset access" next to the person.',
	'help.guide.adminResetAccess.step2.text':
		'Read the note and confirm with "Reset". All the person’s ways to sign in are removed and all their devices are signed out.',
	'help.guide.adminResetAccess.step3.text':
		'Give the person the new link, as with an invitation only to them. It is valid for 7 days and works only once.',
	'help.guide.adminResetAccess.title': 'Reset an access',
	'help.guide.maintenanceEntries.lead':
		'The advisory board keeps one lasting entry for each maintenance, inspection and own check.',
	'help.guide.maintenanceEntries.step1.alt':
		'The page "Maintenance" with the lists "To do" and "Next 90 days".',
	'help.guide.maintenanceEntries.step1.text':
		'Open "Maintenance" in the navigation. On a phone, open "Projects" and choose "Maintenance" there. The page is the control list of the board. The property management keeps the official proof.',
	'help.guide.maintenanceEntries.step2.text':
		'Choose "Add entry" and enter a name and the installation or place. Two lifts are two entries, and so are the maintenance and the inspection of one lift. Then choose the "Kind" and under "Carried out by" who does the work. For "Provider" choose a company from the shared list.',
	'help.guide.maintenanceEntries.step3.text':
		'Under "Repeats" choose weeks, months, years or "once". For something that is checked every week there is "every week"; the guide "Confirm weekly checks" shows how it works. Under "Next date (due by)" enter one particular day. For "every week" enter a day of the week from which it counts under "First week" instead.',
	'help.guide.maintenanceEntries.step4.text':
		'Under "Responsible" choose people with the role of the advisory board. Without a choice the whole board counts. Say whether a report is expected. If something is out of service during the work, tick "Something is out of service" and enter how many days ahead you announce it. "Every week" has neither a report nor an outage. Do not write private details about people in the note. Save with "Add".',
	'help.guide.maintenanceEntries.step5.text':
		'"To do" lists what needs someone: an overdue date, an outage you have to announce, a missing appointment with the company or property management, a missing report or missing weeks. Below are the next 90 days, the weekly checks and all entries by installation or place.',
	'help.guide.maintenanceEntries.step6.text':
		'The card "Maintenance" on the "Overview" also shows the first five points of "To do". WEGweiser also reminds by e-mail in the morning of what is missing or overdue, each time only once. The reminder goes to the responsible people, or to the whole board when nobody is chosen. In the "Settings" you decide whether and how often you get e-mails.',
	'help.guide.maintenanceEntries.step7.text':
		'Narrow the lists with "Kind" and "Carried out by". "Show ended entries" also shows entries you no longer need.',
	'help.guide.maintenanceEntries.step8.text':
		'Choose the name of an entry to open it. With "Edit" you change its details. A new repetition counts from the open date.',
	'help.guide.maintenanceEntries.step9.text':
		'When you no longer need an entry, choose "End". There are no new dates then. An overdue open date is logged as "Not done", and so are all dates that have passed since then. Otherwise the open date is removed. The log stays, and "Resume" brings the entry back. "Delete" is at the very bottom and works only while nothing is logged, for example for an entry added by mistake.',
	'help.guide.maintenanceEntries.title': 'Add maintenance entries',
	'help.guide.maintenanceLog.lead':
		'On the page of an entry you plan the next date and record what happened.',
	'help.guide.maintenanceLog.step1.alt':
		'The page of an entry with its details and the card "Next date".',
	'help.guide.maintenanceLog.step1.text':
		'Open an entry on the page "Maintenance". "Next date" shows the open date. Each entry has only one at a time.',
	'help.guide.maintenanceLog.step2.text':
		'With "Set appointment" you record the day you agreed on, with a time if you like. The due date stays. With "Move" you change the due date. The original one stays visible and counts.',
	'help.guide.maintenanceLog.step3.text':
		'If something will be out of service, choose "Record outage": when it begins, optionally when it ends and the times, and what is out of service. If "Something is out of service" is ticked on the entry, WEGweiser tells you by when you have to announce it; while no outage is recorded, the appointment counts for that. Otherwise you can tick it with "Edit".',
	'help.guide.maintenanceLog.step4.text':
		'Once you have announced the outage, enter the day under "Announced on" and tick "Announced". If the outage moves to start on another day, WEGweiser removes the tick and you announce it again.',
	'help.guide.maintenanceLog.step5.text':
		'When the work is done, choose "Record as done": the day, the result and, if you like, a note and the participants. WEGweiser suggests the next date and you can change it. If further dates have passed meanwhile, the form shows which of them count as not done.',
	'help.guide.maintenanceLog.step6.text':
		'If a date is not needed, choose "Drop" and write down why.',
	'help.guide.maintenanceLog.step7.text':
		'Everything closed is listed under "Log". Where a report is expected, it says "Done according to the management" until someone from the board chooses "Report seen". With "Add file" you can store the report. You do not have to; the original stays with the property management.',
	'help.guide.maintenanceLog.step8.text':
		'With "Correct" you change a done execution. If you ticked off the wrong entry, choose "Take back". That works only for the latest closing and only while nothing is planned for the next date. Result, note, participants or reason and the files are deleted then. The dates created by closing it are removed as well, including those logged as "Not done".',
	'help.guide.maintenanceLog.step9.text':
		'With "Record an earlier execution" you add what happened before WEGweiser. That way the log does not start empty.',
	'help.guide.maintenanceLog.step10.text':
		'Ten years after the day of an execution, WEGweiser automatically deletes its files and the names of the participants. Dates, results and notes stay. "History" shows who changed what and when.',
	'help.guide.maintenanceLog.title': 'Log executions',
	'help.guide.maintenanceWeeks.lead':
		'You confirm what is checked every week by calendar week, several weeks at once if you like.',
	'help.guide.maintenanceWeeks.step1.text':
		'On the page "Maintenance" choose "Add entry" and under "Repeats" choose "every week". Under "First week" enter any day of the week from which it counts. That week may already be over.',
	'help.guide.maintenanceWeeks.step2.text':
		'If you keep a paper list on site, have every check signed there with the date and initials, not with the full name. Then a photo of the list shows no name either. In WEGweiser you do not enter who did the check.',
	'help.guide.maintenanceWeeks.step3.alt': 'The page of a weekly entry with the choice of weeks.',
	'help.guide.maintenanceWeeks.step3.text':
		'Open the entry. "Weeks" shows all calendar weeks of a year, at first the year of the oldest missing week. With "Year" you change the year. Tick the weeks you want to record. Your choice stays when you change the year. The running week works already, later ones do not yet.',
	'help.guide.maintenanceWeeks.step4.text':
		'Choose "Confirm". If there was a defect, tick "defect found" for that week and describe it. With "Choose a photo" you can attach a photo of the signed list. It belongs to all weeks you confirm in this step.',
	'help.guide.maintenanceWeeks.step5.text':
		'If nobody had to check in a week, choose "Drop" and write down why. The week is not missing then.',
	'help.guide.maintenanceWeeks.step6.text':
		'If you made a mistake, tick the week and choose "Take back". If the week still counts, it is open again. Its note or reason is deleted. The photo is deleted once you take back the last week it belongs to.',
	'help.guide.maintenanceWeeks.step7.text':
		'A week without a record is "still open" at first. From the 10th of the next month on it says "missing". What counts is the month of the Sunday of that week. Missing weeks are on the page "Maintenance" under "To do". The card "Maintenance" on the "Overview" shows only the first five points of it. You can record missing weeks at any time.',
	'help.guide.maintenanceWeeks.step8.text':
		'When you no longer need the check, choose "End". The running week and all later ones no longer count then. If it should repeat at another interval instead of every week, end the entry and add a new one.',
	'help.guide.maintenanceWeeks.step9.text':
		'Ten years after the last week a photo belongs to, WEGweiser deletes it automatically. Weeks, results and notes stay.',
	'help.guide.maintenanceWeeks.title': 'Confirm weekly checks',
	'help.guide.projectsComments.lead': 'Under a task you discuss everything that belongs to it.',
	'help.guide.projectsComments.step1.text':
		'Open a task. "Comments" lists all of them, the oldest first, with name, date and time. In the list and on the card a number shows how many there are. You can write with the right "Comment" or higher. In an archived project you can only read.',
	'help.guide.projectsComments.step2.text':
		'Write your text in the field "New comment" and choose "Send", or press Ctrl/⌘ + Enter. If you close the task before that, the text is still there when you open it again. If you reload the page or leave WEGweiser, it is lost; the browser asks first.',
	'help.guide.projectsComments.step3.text':
		'The bar above the field formats the text: in the first menu you choose "Text" or "Heading", next to it are lists, bold, italic, struck through, link, quote and code. "Clear formatting" removes the formatting of the selected text, or of the whole field without a selection; links stay. What does not fit into the row is behind the three dots. With the keyboard: Ctrl/⌘ + B for bold, I for italic, K for a link, Ctrl/⌘ + Shift + 8 for a bulleted list. "Keyboard shortcuts" lists them all. Esc leaves the field.',
	'help.guide.projectsComments.step4.text':
		'Change your own comment with "Edit" and "Save". It then says "edited". Nobody can change the comments of others.',
	'help.guide.projectsComments.step5.text':
		'"Delete" and a confirmation remove your comment for good. With the right "Manage" this works for the comments of others too. The history of the task then says who deleted whose comment, not the text.',
	'help.guide.projectsComments.step6.text':
		'A new comment sends an e-mail to those responsible, also through their roles, to those involved and to everyone who has already commented there, as far as they may see the project. You get none for your own, and changes or deletions send nothing. Whether and when you get e-mails is set under "Settings".',
	'help.guide.projectsComments.title': 'Comments',
	'help.guide.projectsFields.lead':
		'With custom fields you record in every task what matters in your project, for example the costs or the company that does the work.',
	'help.guide.projectsFields.step1.alt':
		'The project settings with the card "Custom fields": fields with their name and type, and buttons to save, move and delete them.',
	'help.guide.projectsFields.step1.text':
		'Open the project and choose "Project settings". With the right "Manage" you find "Custom fields" there, with the fields of the project, and can add and change them. Every field appears in all tasks and sub-tasks of this project.',
	'help.guide.projectsFields.step2.text':
		'Enter a name under "Name of the field", choose the type and then "Add field". Think about the type first: it cannot be changed later. A project has at most 50 fields, and every name can be used only once.',
	'help.guide.projectsFields.step3.text':
		'The type says what goes into the field. "Text" is one line of up to 500 characters, "Number" a number with or without decimals, "Amount" a sum in euros and "Date" one particular day. "Person" is someone who can see the project, "Service provider" a company from the shared list. For a "Choice", "Add option" below the field sets what there is to choose from, for example "Requested" and "Ordered". The unit of a number goes into the name, for example "Area in m²".',
	'help.guide.projectsFields.step4.text':
		'Costs belong in the type "Amount". Only the advisory board and the property management see this field in the tasks, as a column and in the filter. Nobody else learns there that the field exists. Someone who manages the project without one of these roles sees only its name and type in the project settings. Everyone in the project sees fields of any other type, so do not write amounts there.',
	'help.guide.projectsFields.step5.text':
		'To fill them in, open a task. The fields are above the description. You need the right "Edit" for this. There is no save button: a change is saved when you pick it or leave the field. Every field can stay empty. An amount is written like this, for example: "1,234.56". If WEGweiser does not understand what you typed, the field says why and keeps it. In an archived project you can only look at the fields.',
	'help.guide.projectsFields.step6.text':
		'In a field of the type "Service provider" you choose a company that is not archived. Below it, the advisory board and the property management see phone and e-mail address, if they have been entered, and "To the service provider" opens the page of the company. Everyone else sees only the name of the company.',
	'help.guide.projectsFields.step7.text':
		'The history of the task shows who changed which field and when, but not what was in it. For amounts, the advisory board and the property management also see the old and the new amount there. For everyone else this entry is missing.',
	'help.guide.projectsFields.step8.text':
		'With the right "Manage" you change the name of a field in the project settings and choose "Save". "Move up" and "Move down" put the fields in order. The tasks and the columns of the list show them in the same order. You change the options of a choice in the same way.',
	'help.guide.projectsFields.step9.text':
		'When you choose "Delete", WEGweiser first tells you in how many tasks the field is filled in. Once you confirm, the field is gone with everything entered in it. If you delete an option, the field is empty in the tasks where it was chosen. Neither can be undone. Only people who may see amounts can delete a field of the type "Amount". The advisory board and the property management still see the deleted amounts in the history of the tasks.',
	'help.guide.projectsFields.step10.text':
		'When you duplicate a task, the copy takes over the fields of the types "Text", "Number", "Choice", "Person" and "Service provider". Dates and amounts belong to the original task and are empty in the copy. People and companies that can no longer be chosen are missing there too.',
	'help.guide.projectsFields.title': 'Use custom fields',
	'help.guide.projectsFiles.lead': 'How to attach files to a task and get them back.',
	'help.guide.projectsFiles.step1.text':
		'Open a task or sub-task. "Files" lists its files with name, size, person and date. In the list and on the card a number shows how many there are. You can see and download them with any right in the project.',
	'help.guide.projectsFiles.step2.text':
		'To attach files you need the right "Edit" or higher. Choose "Add file" or drag files into this area. Allowed are PDF, images (JPEG, PNG, WebP, HEIC), Word, Excel, PowerPoint, OpenDocument, text and CSV, at most 25 MB per file.',
	'help.guide.projectsFiles.step3.text':
		'Each file shows how far it is. "Cancel" stops it. If it did not work, choose "Upload again" or "Remove". If you close the task, the upload goes on. If you reload the page or leave WEGweiser while a file is still uploading, the browser asks first.',
	'help.guide.projectsFiles.step4.text':
		'Choose the name of a file to download it. WEGweiser shows no preview. Files are not checked for viruses, so open only what you expect.',
	'help.guide.projectsFiles.step5.text':
		'"Delete" and a confirmation remove a file for good. You need the right "Edit" for this. When the task is deleted, its files are deleted too. The history of the task says who added or deleted a file, and when. In an archived project you can only download files.',
	'help.guide.projectsFiles.step6.text':
		"Upload copies only. Whatever is binding stays with the property management or in the board''s Google Drive. Whoever may see the project also sees its files, including quotes and invoices with amounts.",
	'help.guide.projectsFiles.step7.text':
		'WEGweiser deletes a file automatically ten years after its task was completed. For a sub-task that was never ticked off, the parent task counts. If you open the task again, the period stops running. Files of tasks that are never completed are kept.',
	'help.guide.projectsFiles.title': 'Attach files',
	'help.guide.projectsFilter.lead':
		'How to show custom fields as columns and find the tasks in a project that you need right now.',
	'help.guide.projectsFilter.step1.text':
		'Open a project that has custom fields. The list shows the first two as columns. Choose "Columns" and tick the fields you want to see. You can also remove every tick. On narrow screens the fields are below each other with the task. The cards on the board show no custom fields. Fields of the type "Amount" are there as a column, for sorting and in the filter only for the advisory board and the property management.',
	'help.guide.projectsFilter.step2.text':
		'"Sort by" also lists the custom fields. When you choose one, the button beside it switches between "Ascending" and "Descending". Tasks with nothing entered in this field always come last. A choice is sorted in the order of its options. The sorting applies within every section, in the list and on the board.',
	'help.guide.projectsFilter.step3.text':
		'To filter, choose "Filter" and then the field. For "Choice", "Person" and "Service provider" you tick one or more entries: it is enough if one of them matches. For "Text" you enter a part of the text under "Contains". For "Number", "Amount" and "Date" you fill in "From", "To" or both. Both limits are included. "Apply" puts the filter on the list and the board.',
	'help.guide.projectsFilter.step4.text':
		'"Not given" finds tasks in which the field is empty. The advisory board and the property management can also filter a field of the type "Service provider" by "Trade".',
	'help.guide.projectsFilter.step5.alt':
		'A project as a list with the columns "Kosten" and "Firma". Above it is an active filter by a company, with the number of tasks shown.',
	'help.guide.projectsFilter.step5.text':
		'Above the tasks you see which filters are active and how many tasks are shown. Every field has at most one filter. If you filter by several fields, all filters must match. Choose a filter to change it, or the cross beside it to remove it. "Clear all filters" removes all of them at once.',
	'help.guide.projectsFilter.step6.text':
		'A filter also finds sub-tasks. The task then appears, and below its name "Matches:" names the sub-task, which you can open right there. A done sub-task is named too, with "(done)". Several filters must match the same task or the same sub-task. For "Not given" only the task itself counts. While such a filter is active, sub-tasks are not searched. Columns and sorting also use only the task itself.',
	'help.guide.projectsFilter.step7.text':
		'"Show" and "Only mine" apply in addition to the filter and look at the task, not at its sub-tasks. If you miss a task, check these two as well. When you add a task that does not match the filter, WEGweiser tells you that it has been added but is hidden.',
	'help.guide.projectsFilter.step8.text':
		'WEGweiser remembers the columns and the sorting by a custom field on this device for this project. All other ways of sorting apply to all projects.',
	'help.guide.projectsFilter.step9.text':
		'WEGweiser does not remember filters. They end when you reload the page, close WEGweiser or sign out.',
	'help.guide.projectsFilter.title': 'Sort and filter tasks',
	'help.guide.projectsMyTasks.lead':
		'Here you see at a glance what you have to do, across all projects.',
	'help.guide.projectsMyTasks.step1.alt':
		'The page "My tasks" with the filters "Also involved" and "Also done".',
	'help.guide.projectsMyTasks.step1.text':
		'Choose "My tasks" in the navigation. On a phone, open "Overview" and choose the link "Show all" at "My next tasks".',
	'help.guide.projectsMyTasks.step2.text':
		'You see the open tasks and sub-tasks that you or one of your roles are responsible for, grouped into "Overdue", "Upcoming" and "No date". Tasks of archived projects are left out.',
	'help.guide.projectsMyTasks.step3.text':
		'"Also involved" adds tasks you are involved in. "Also done" adds what was done most recently.',
	'help.guide.projectsMyTasks.step4.text':
		'Tick a task when it is done. You need the right "Edit" in its project for this.',
	'help.guide.projectsMyTasks.step5.text':
		'Choose the name of a task to open it. "Close" takes you back to "My tasks".',
	'help.guide.projectsMyTasks.step6.text':
		'The page "Overview" shows your next five tasks and your projects with the number of open tasks.',
	'help.guide.projectsMyTasks.title': 'My tasks',
	'help.guide.projectsProviders.lead':
		'The advisory board and the property management keep one shared list of the companies they work with.',
	'help.guide.projectsProviders.step1.alt':
		'The page "Service providers" with the search, the choice "Trade" and a list of companies.',
	'help.guide.projectsProviders.step1.text':
		'Open "Service providers" in the navigation. On a phone, open "Projects" and choose "Service providers" there. The list shows each company with its trades, its phone number and the number of its open tasks.',
	'help.guide.projectsProviders.step2.text':
		'Choose "Add service provider" and enter the company. Enter, a comma or "Add" adds a trade, "Add contact" adds a person. A contact needs a name, everything else can stay empty. WEGweiser saves phone numbers in the international notation: "030 1234567" becomes "+49 30 1234567". If the company is already in the list, the form tells you. Save with "Add".',
	'help.guide.projectsProviders.step3.text':
		'Write in the note only what you need for the work, for example "Maintenance in autumn". Private details about people do not belong there. Everyone on the advisory board and in the property management sees notes and contacts.',
	'help.guide.projectsProviders.step4.text':
		'To find a company, type into "Search company, trade or contact" or pick one under "Trade". Choose its name to see all details.',
	'help.guide.projectsProviders.step5.text':
		'"Edit" changes the details and removes contacts that are no longer right. If someone else has saved in the meantime, the form tells you and keeps what you entered. "Load current state" replaces it with what is saved. To spell a trade differently, remove it and type it again. The new spelling then applies to every company with that trade.',
	'help.guide.projectsProviders.step6.text':
		'On the page of a company, "Tasks" lists the tasks and sub-tasks in which it is chosen in a field of the type "Service provider": first the open ones, then the finished ones. You see only tasks of projects you have access to. Tasks of archived projects are marked "Archived" and do not count as open in the list. When you open a task from here, "Close" takes you back to the company.',
	'help.guide.projectsProviders.step7.text':
		'When you no longer work with a company, choose "Archive" on its page. The list then shows it only with "Show archived". It can no longer be chosen in tasks. Where it is already chosen, it stays and is marked "Archived". "Bring back" puts it into the normal list again.',
	'help.guide.projectsProviders.step8.text':
		'After archiving, WEGweiser keeps contacts, phone, e-mail address, address and note for another three years and then deletes them automatically. Company and trades stay. The page of the company shows the date. If you bring it back before then, nothing is deleted. You can still edit an archived company, for example to remove a contact earlier; details you enter after the period are deleted the next night.',
	'help.guide.projectsProviders.step9.text':
		'"Delete" removes a company at once with all details and contacts, for example when it is in the list twice. This cannot be undone. A company that is still chosen in a task or a maintenance entry cannot be deleted. That can also be something you do not see. Archive the company in this case.',
	'help.guide.projectsProviders.title': 'Keep the service providers up to date',
	'help.guide.projectsRights.lead':
		'Admins create projects. Whoever may manage a project decides who can see and change it.',
	'help.guide.projectsRights.step1.alt': 'The page "Projects" with the button "Create project".',
	'help.guide.projectsRights.step1.text':
		'Open "Projects". As an admin, choose "Create project", enter a name and choose "Create".',
	'help.guide.projectsRights.step2.text':
		'At first, a new project is open to the advisory board with the right "Delete" and to the property management with the right "Edit". House staff have no access. Admins can always "Manage".',
	'help.guide.projectsRights.step3.text':
		'Open the project and choose "Project settings". You see the link with the right "Delete" or "Manage". Under "Sections" you add, rename, move and delete sections. Tasks of a deleted section move to another one.',
	'help.guide.projectsRights.step4.text':
		'With the right "Manage" you change the name, under "Custom fields" the fields of the tasks and under "Rights per role" the right of each role: "Read" to look, "Comment" to look and to comment, "Edit" for tasks, "Delete" also to delete and for sections, "Manage" for everything. Then choose "Save rights".',
	'help.guide.projectsRights.step5.text':
		'Under "Exceptions for people" you give one person a higher right. It never gives them less than their role does.',
	'help.guide.projectsRights.step6.text':
		'When a plan is over, choose "Archive project" (right "Manage"). Its tasks can then only be viewed, and only people with the right "Manage" see the project in the list. "Restore project" brings it back.',
	'help.guide.projectsRights.step7.text': '"Deleted tasks" shows who deleted which task and when.',
	'help.guide.projectsRights.title': 'Projects and rights',
	'help.guide.projectsTasks.lead': 'How to add tasks, work on them and tick them off.',
	'help.guide.projectsTasks.step1.text':
		'Open "Projects" and choose a project. Its tasks are grouped by section. "Sort by", "Show" and "Only mine" change the view. If the project has custom fields, "Filter" and "Columns" are there too.',
	'help.guide.projectsTasks.step2.text':
		'"List" and "Board" switch the view. On the board every section is a column and every task a card. On narrow screens the columns are below each other. Your choice is kept on this device.',
	'help.guide.projectsTasks.step3.text':
		'Enter a name under "Add task" in a section and choose "Add". You need the right "Edit" for this.',
	'help.guide.projectsTasks.step4.text':
		'Choose the name of a task to open it. There you change name, due date, priority and description. If the project has custom fields, they are above the description. The bar above the description formats it, for example with a heading, lists and links; "Keyboard shortcuts" lists the keys. To open a link in the description, click into it, choose "Link" and then "Open". There is no save button: a change is saved when you pick it or leave the field.',
	'help.guide.projectsTasks.step5.text':
		'Open "Responsible" and tick people or roles. Under "Involved" you choose who else takes part.',
	'help.guide.projectsTasks.step6.text':
		'Under "Sub-tasks", "Add sub-task" splits the task into steps. Sub-tasks have no sub-tasks of their own.',
	'help.guide.projectsTasks.step7.text':
		'Tick the task in the list, on its card or tick "Done" in the task. "Show" with "Done" or "All" lists finished tasks. Remove the tick to open it again.',
	'help.guide.projectsTasks.step8.text':
		'"Move" takes a task to another section. With "Manual order" it also offers "Move up" and "Move down". With a mouse you can drag the task too: grab it by the three lines before its name and let go at the new place. Within a section this works only with "Manual order", otherwise only the section changes.',
	'help.guide.projectsTasks.step9.text':
		'For a copy you need the right "Edit". Choose "Duplicate" in the task, then the section and "Duplicate" again. The copy takes over description, priority, people, sub-tasks and custom fields, but neither comments nor files. It is open and has no due date. Custom fields of the types "Date" and "Amount" are empty in the copy. A sub-task is copied at once.',
	'help.guide.projectsTasks.step10.text':
		'With the right "Delete" you find "Delete" in the task. Its sub-tasks and files are deleted too. This cannot be undone.',
	'help.guide.projectsTasks.title': 'Tasks',
	'help.guide.settingsAppearance.lead': 'You adjust the appearance for your device.',
	'help.guide.settingsAppearance.step1.text':
		'Open "Settings" in the navigation or choose your profile in the top bar.',
	'help.guide.settingsAppearance.step2.alt': 'The settings with the choices for appearance.',
	'help.guide.settingsAppearance.step2.text':
		'Under "Appearance" choose "Light", "Dark" or "Like the system". The setting applies to this device only.',
	'help.guide.settingsAppearance.title': 'Change the appearance',
	'help.guide.settingsLanguage.lead': 'WEGweiser is available in German and in English.',
	'help.guide.settingsLanguage.step1.text': 'Open "Settings" in the navigation.',
	'help.guide.settingsLanguage.step2.alt': 'The settings with the choice of language.',
	'help.guide.settingsLanguage.step2.text':
		'Under "Language" choose the language you want. It is saved in your account and applies on every device.',
	'help.guide.settingsLanguage.title': 'Change the language',
	'help.guide.settingsNotifications.lead':
		'You decide whether and how often WEGweiser sends you e-mails about what is new.',
	'help.guide.settingsNotifications.step1.text':
		'Open "Settings" and go to "Notifications by e-mail".',
	'help.guide.settingsNotifications.step2.text':
		'WEGweiser writes to you when someone makes you responsible for a task and when one of your open tasks is due today. This also applies when one of your roles is responsible. You are told about new comments on tasks you are responsible for, involved in or have commented on yourself. You are also told when someone changes your roles. If you are on the advisory board, WEGweiser also reminds you of the maintenance: of an overdue date or a missing appointment, of an outage you have to announce, of a missing report and of missing weeks. This applies to entries you are responsible for or for which nobody is chosen.',
	'help.guide.settingsNotifications.step3.text':
		'Choose "At once", "Once a day at 7 a.m." or "Off". The summary only comes when there is something new.',
	'help.guide.settingsNotifications.step4.text':
		'When it says "Saved.", the setting applies on all your devices. Invitations and new access links always come by e-mail.',
	'help.guide.settingsNotifications.title': 'Set up notifications by e-mail',
	'help.guide.settingsSecurity.lead':
		'With more than one way to sign in you can still get in when a device is lost.',
	'help.guide.settingsSecurity.step1.text': 'Open "Settings" and choose "Sign-in and security".',
	'help.guide.settingsSecurity.step2.alt':
		'The "Sign-in and security" page with the "Passkeys" section and the button "Add passkey".',
	'help.guide.settingsSecurity.step2.text':
		'Under "Passkeys" choose "Add passkey" and confirm on your device. You can do this on a second device too.',
	'help.guide.settingsSecurity.step3.text':
		'Under "Password and authenticator app" choose "Set up", pick a password of at least 12 characters and scan the QR code with the app.',
	'help.guide.settingsSecurity.step4.text':
		'Under "Signed-in devices" you sign out all other devices, for example when a phone is lost.',
	'help.guide.settingsSecurity.title': 'Set up more ways to sign in',
	'help.guide.signInAuthenticator.lead':
		'You sign in with your e-mail address, your password and a code from the authenticator app.',
	'help.guide.signInAuthenticator.step1.text':
		'On the sign-in page enter your e-mail address and choose "Continue".',
	'help.guide.signInAuthenticator.step2.text': 'Enter your password and choose "Sign in".',
	'help.guide.signInAuthenticator.step3.text':
		'Open the authenticator app on your phone and find the entry for WEGweiser.',
	'help.guide.signInAuthenticator.step4.text':
		'Enter the current six-digit code and choose "Confirm". If the code has expired, wait for the next one.',
	'help.guide.signInAuthenticator.title': 'Sign in with a password and an authenticator app',
	'help.guide.signInLockedOut.lead': 'The link has expired or you no longer have your device?',
	'help.guide.signInLockedOut.step1.text':
		'An invitation link works only once and is valid for 7 days. After that it no longer opens a setup.',
	'help.guide.signInLockedOut.step2.text':
		'If a device is lost, try another way to sign in that you set up: a passkey on another device, or a password with an authenticator app.',
	'help.guide.signInLockedOut.step3.text':
		'If nothing works any more, ask the admin to reset your access. You then get a new link.',
	'help.guide.signInLockedOut.step4.text':
		'Write to the advisory board if you cannot reach the admin. The address is at the bottom of this page.',
	'help.guide.signInLockedOut.title': 'I can no longer get in',
	'help.guide.signInPasskey.lead': 'With a passkey you do not need a password.',
	'help.guide.signInPasskey.step1.text': 'Open the WEGweiser sign-in page.',
	'help.guide.signInPasskey.step2.alt':
		'The WEGweiser sign-in page with the button "Sign in with passkey".',
	'help.guide.signInPasskey.step2.text': 'Choose "Sign in with passkey".',
	'help.guide.signInPasskey.step3.text':
		'Confirm on your device with your fingerprint, your face or your PIN. Then you are signed in.',
	'help.guide.signInPasskey.title': 'Sign in with a passkey',
	'help.guide.signInSso.lead':
		'If your access is linked to a Google or Microsoft account, you sign in with it.',
	'help.guide.signInSso.step1.text':
		'Open the sign-in page. You see "Sign in with Google" or "Sign in with Microsoft" when WEGweiser is set up for it.',
	'help.guide.signInSso.step2.text':
		'Choose the provider your access is linked to and sign in there.',
	'help.guide.signInSso.step3.text':
		'If WEGweiser says that the account is linked to no access, set up the access through the invitation link first and link the account in the settings.',
	'help.guide.signInSso.title': 'Sign in with Google or Microsoft',
	'help.hint.amountField.label': 'Which type fits costs?',
	'help.hint.amountField.text':
		'Amounts in euros belong in the type "Amount": only the board and the property management see them. Everyone in the project sees a field of the type "Text" or "Number".',
	'help.hint.authenticatorCode.label': 'What is the code with six digits?',
	'help.hint.authenticatorCode.text':
		'The authenticator app on your phone shows a code with six digits. It changes every 30 seconds. Enter the code that is shown right now.',
	'help.hint.close': 'Close hint',
	'help.hint.guideLink': 'More in the help',
	'help.hint.history.label': 'Why can entries not be changed?',
	'help.hint.history.text':
		'The history should still show later on who changed what. That is why nobody can change or delete it, not even an admin.',
	'help.hint.hvDone.label': 'What does “Done according to the management” mean?',
	'help.hint.hvDone.text':
		'The execution is recorded, but nobody from the advisory board has seen the report yet. "Report seen" confirms it. Where no report is expected, it simply says "Done".',
	'help.hint.notifications.label': 'What does WEGweiser notify me about?',
	'help.hint.notifications.text':
		'You get a notification when someone makes you responsible for a task, also through one of your roles, when an open task you are responsible for is due today, when there is a new comment on a task you are responsible for, involved in or have commented on, and when someone changes your roles. The advisory board also gets reminders of the maintenance.',
	'help.hint.passkey.label': 'What is a passkey?',
	'help.hint.passkey.text':
		'A passkey replaces the password. You confirm the sign-in on your device with your fingerprint, your face or the device PIN.',
	'help.hint.peopleInvite.label': 'How do I invite a person?',
	'help.hint.peopleInvite.text':
		'You invite a person with a name, an e-mail address and a role. They get a link that works only once and is valid for 7 days. Give it only to the person it is for.',
	'help.hint.projectRights.label': 'What do the rights mean?',
	'help.hint.projectRights.text':
		'"Read" means looking, "Comment" also writing comments, "Edit" adding and changing tasks, "Delete" also deleting tasks and managing sections, "Manage" also name, custom fields, rights and archive. With several roles, the highest right counts.',
	'help.hint.reportSeen.label': 'What does “Report seen” mean?',
	'help.hint.reportSeen.text':
		'Someone from the advisory board has seen the report of an execution. You do not have to upload it for that; the original stays with the property management.',
	'help.hint.securityAccess.label': 'Why do I need a second way in?',
	'help.hint.securityAccess.text':
		'With a second way to sign in you still get in when you lose a device. For example, set up another passkey or an authenticator app.',
	'help.nav.link': 'Help',
	'help.nav.signInLink': 'Help with signing in',
	'help.overview.glossaryLink': 'Terms explained',
	'help.overview.guideCount': '{count, plural, one {# guide} other {# guides}}',
	'help.overview.heading': 'Help',
	'help.overview.lead': 'Guides for everything you can do in WEGweiser.',
	'help.overview.leadSignedOut': 'Guides for signing in. They work without signing in.',
	'help.page.back': 'Back to help',
	'help.page.glossary': 'Terms in this guide',
	'help.page.overline': 'Help',
	'help.page.related': 'More guides',
	'help.page.steps': 'Steps',
	'help.page.termsHeading': 'Terms',
	'help.page.termsLead': 'Explained in short: words you meet in WEGweiser.',
	'help.title.glossary': 'Terms – WEGweiser',
	'help.title.guide': 'Guide – WEGweiser',
	'help.title.overview': 'Help – WEGweiser',
	'help.topic.admin': 'Administration',
	'help.topic.maintenance': 'Maintenance',
	'help.topic.projects': 'Projects and tasks',
	'help.topic.settings': 'Settings',
	'help.topic.signIn': 'Signing in',
} satisfies Partial<Messages>;

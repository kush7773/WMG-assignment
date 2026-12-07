# Campus Learning Resource Booking and Analytics System

**[Open the online WMG Spaces demo](https://kush7773.github.io/WMG-assignment/?v=f2fc5ba)** · **[View the interface source](https://github.com/kush7773/WMG-assignment/blob/main/web/index.html)** · **[Browse the full project](https://github.com/kush7773/WMG-assignment)**

To use the working booking interface, clone this repository and run:

```bash
python3 web_app.py --sample-data
```

Then open [http://127.0.0.1:8000](http://127.0.0.1:8000) on the same computer and sign in with one of the sample accounts below. The online demo is a public, static interface using sample data for viewing and navigation. The Python server and SQLite database provide the working booking features.

This is a complete Python prototype for the standard project scenario in Programming for Artificial Intelligence WM9QF-15. It uses Python functions, classes and composition, SQLite/SQL, exception handling, file operations, and unittest. The application has a command-line menu, exports charts as PNG files, and generates HTML reports with data tables.

```bash
python -m pip install -r requirements.txt
python app.py --demo
```

Demo accounts:

| Username | Password | Permissions |
|---|---|---|
| admin | Demo-Booking-2026! | Manage bookings, view detailed data and reports, permanently delete bookings, and view the audit log |
| staff | Demo-Booking-2026! | Manage bookings and view detailed data and reports; cannot permanently delete bookings or view the audit log |
| viewer | Demo-Booking-2026! | View the resource list and summary reports; cannot view individual booking details or modify data |

All sample students, room identifiers, and bookings are fictional. The seed data contains 12 students, 3 login accounts, 10 resources, and 231 bookings, covering **2026-11-16 to 2026-12-13**. The room names take inspiration from real WMG buildings; they are not actual bookable room listings.

| Option | Action |
|---|---|
| 1 / 2 | View resource IDs / user IDs to select the resource and user for a booking |
| 3 | Search by date, resource, status, the user's department or course, resource name, or booking reason; leave filters blank to apply no restriction |
| 4 | Create a booking: enter the user ID, resource ID, date, start time, end time, and reason |
| 5 | Update a booking; after entering the booking ID, leave a field blank to keep its current value |
| 6 | Set the status to `confirmed`, `cancelled`, or `completed` |
| 7 | Permanently delete a booking as an administrator; enter `DELETE` to confirm |
| 8 | View total bookings, cancellation rate, booked hours, and resource rankings |
| 9 | Generate four charts, CSV tables, JSON data, and an HTML report |
| 10 | Export booking details to CSV using optional filters |
| 11 | View update, cancellation, and deletion events as an administrator |
| 0 | Exit; committed data is retained |

Use `YYYY-MM-DD` for dates and `HH:MM` for times, for example, `2026-11-19`, `10:00`, and `11:00`. Non-cancelled bookings for the same resource on the same day must not overlap. However, one booking may start exactly when another ends. Cancelling a booking keeps its record and releases the time slot. Deleting a booking changes historical statistics, so use a newly created temporary record when demonstrating deletion.

Search terms match resource names or the `reason` field literally. `%` and `_` are not treated as user-defined SQL wildcards. Date filters include both the start and end dates. Available search sorting options are `date`, `date_desc`, and `resource`.

Each report or CSV export is saved in a new timestamped folder under `reports/`. Keep the HTML report together with its accompanying PNG files; do not share the HTML file alone.

1. `app.py` and `cli.py`: Where the application starts and how the menu calls the other modules.
2. `rules.py`: Input validation, dates, time conversion to minutes, and time interval overlap checks.
3. `models.py`: Classes, objects, attributes, and read-only data objects.
4. `schema.sql` and `database.py`: Table relationships, foreign keys, connections, and transactions.
5. `repository.py`: SELECT, JOIN, parameter placeholders, and dynamic filtering.
6. `service.py`: Creating, updating, cancelling, and deleting bookings, and enforcing business rules.
7. `auth.py`: Login, password hashing, sessions, and permissions.
8. `analytics.py`: Definitions used in calculations, aggregate queries, and resources with no bookings.
9. `exports.py`: CSV, Matplotlib, HTML, and file output.

## WMG Spaces web interface

The `web_app.py` interface connects directly to the same authentication, booking,
and analytics services as the command-line application. It needs only Python 3's
standard library; Matplotlib is not needed to show the web analytics screen.

```bash
python3 web_app.py --sample-data
```

Open `http://127.0.0.1:8000` on the same computer. Use the fictional credentials
listed above. The web interface stores its data in `data/wmg_spaces.sqlite`, separate from
the command-line app's default database and the previous `data/campus_spaces.sqlite` preview. Starting it again retains any bookings
you made. To rehearse with a fresh database, pass a new path, for example:

```bash
python3 web_app.py --sample-data --db data/rehearsal.sqlite --port 8001
```

Use **Sign out** before switching between `admin`, `staff`, and `viewer`; on narrow screens it appears beside the WMG logo. The web sign-in accepts these usernames in any letter case, while the shared sample password must be entered exactly.

The **Overview** opens with a large campus photograph and shows the current day's booking totals, recent reservations and a live
availability snapshot. The **Bookings** screen lets staff or admin users search by date range, resource,
status and text, then create, edit, cancel, restore or complete records. Only an
admin can permanently delete a booking. The **Resources** screen lists active and
archived resources with WMG building photography and lets staff check their available times. The photos show buildings or the campus, not verified images of individual rooms. The **Available
times** screen shows a day timeline of live one-hour suggestions from 09:00 to 18:00; selecting one
pre-fills the booking form. The backend checks for conflicts again when saved.
The **Analytics** screen shows totals, resource and department demand, busiest
start hours and daily bookings for a chosen date range. The **Activity log** is
available to admins. Viewer accounts can see resources and summary analytics,
but not individual booking records. The interface includes responsive layouts and
motion that respects reduced-motion settings.

For a quick live presentation, sign in as `staff`, open **Availability**, choose
the fictional EMB Focus Room 03 on 2026-11-30, select a free slot, create a booking,
then revisit Availability to show the slot is occupied. Cancel that new booking
to show that the slot becomes available again. Use a new database for each
rehearsal if you want the same starting counts. This remains a localhost prototype with
fictional data and sample credentials, intended for the group presentation. The interface
is designed as a credible product workflow; it is not connected to university systems.

The WMG visual direction draws on the [official WMG facilities page](https://warwick.ac.uk/fac/sci/wmg/about/location-facilities/). Photographs of the Prof. Lord Bhattacharyya Building, International Manufacturing Centre, International Digital Laboratory, Materials Engineering Centre, and Energy Innovation Centre are sourced from that page and belong to WMG, University of Warwick. The [WMG logo](https://warwick.ac.uk/fac/sci/wmg/logo.svg) is stored locally, with a light-text variant for the dark header. This is a student project, not an official Warwick service. The campus backdrop changes as visitors scroll or move between booking screens. Motion focuses on the hero entrance, campus scene crossfades, navigation and control feedback, with reduced-motion support. The visual review used [taste-skill](https://github.com/leonxlnx/taste-skill), [Emil Kowalski's design engineering skills](https://github.com/emilkowalski/skills), and [Impeccable](https://github.com/pbakaus/impeccable). The interface includes a locally served [Manrope font](https://fonts.google.com/specimen/Manrope); its OFL license is in `web/assets/OFL-Manrope.txt`.

See `ASSESSMENT_COVERAGE.md` for what the working prototype demonstrates and what
the group still needs to document or present for the assessment.

# AI log

Every time you give an AI tool a significant prompt, add an entry. Three lines each.

## Build 1

### Prompt 1: Build 1 implementation (docs/build-1.md)
- **What I asked:** Help me implement Build 1 of the Event Ticketing and Booking Platform, following the project requirements in the README and `docs/build-1.md`.
- **What came back:** JavaScript ES modules for the domain errors, ID and booking reference generation, FIFO waitlist queue, inventory management, demo, and lookup benchmark. Tests were also created to verify the main business rules.
- **What was wrong (or "nothing"):** Some issues were identified during testing and review, including a missing event existence check in `addTier()`, a missing `tierId` in booking records, and the need to validate booking totals and prevent duplicate references. These were corrected.

### Prompt 2: Code review and testing
- **What I asked:** Help me review the Build 1 implementation, run the automated tests, investigate failures, and verify the demo and benchmark.
- **What came back:** Guidance for reviewing the domain functions, writing and running tests, correcting errors, and understanding the difference between array lookup and Map lookup.
- **What was wrong (or "nothing"):** Three tests initially failed. The problems were traced to the missing event existence check and missing booking `tierId`. After corrections, all 38 tests passed. The demo and benchmark also ran successfully.

### Prompt 3: Build 1 verification and debugging
- **What I asked:** Help me verify the completed Build 1 implementation, investigate failing automated tests, and confirm that the demo and benchmark meet the acceptance requirements.
- **What came back:** Step-by-step debugging guidance, corrections to the inventory functions, explanations of the test failures, and guidance on verifying the demo and lookup benchmark.
- **What was wrong (or "nothing"):** Three tests initially failed because `addTier()` did not check for an unknown event and booking records did not retain their `tierId`. Both issues were corrected. All 38 automated tests subsequently passed, and both the demo and benchmark ran successfully.

## Build 2

### Prompt 1: Build 2 implementation and testing
- **What I asked:** Help me implement Build 2 using the requirements in `docs/build-2.md`, including stable merge sort, event publishing, searching, filtering, sorting, and automated tests.
- **What came back:** Guidance and JavaScript implementations for the sorting, event publishing, and event search functions, together with tests for the required behaviours.
- **What was wrong (or "nothing"):** Some test cases were initially placed in the wrong test file. They were moved to `test/inventory.test.js`. After correction, all 72 tests passed.

## Build 3

### Prompt 1: Architecture, booking state machine, and HTTP server
- **What I asked:** Help me implement Build 3 according to the project requirements, including the layered architecture documentation, booking state machine, HTTP router, Node.js server, static file serving, error handling, and automated tests.
- **What came back:** Guidance and JavaScript implementations for the booking state machine, route matching, HTTP server, configuration, and server startup. Three Mermaid diagrams were also created to document the architecture layers, data model, and booking lifecycle.
- **What was wrong (or "nothing"):** The `package.json` edit initially contained invalid JSON because a closing brace was missing. This was corrected. The architecture document also initially had incorrectly placed Markdown code fences, which were fixed. All 93 automated tests passed, and the server was manually verified using `npm start` and `curl http://localhost:3000/health`.

## Build 4

### Prompt 1: REST API implementation
- **What I asked:** Help me implement Build 4 of the Event Ticketing and Booking Platform, following `docs/build-4.md`, including the in-memory repository, event and booking services, mock payment gateway, REST API routes, and API-level tests.
- **What came back:** Guidance and JavaScript implementations for the repository, services, payment gateway, API routes, consistent error responses, and tests using a real HTTP server on a free port.
- **What was wrong (or "nothing"):** The repository uses a temporary `getDomainStore()` bridge to work with the existing domain functions. This is a known architectural limitation to address when persistent storage is introduced. The implementation was also reviewed to ensure that API field names map correctly to the existing domain model.

### Prompt 2: API review, debugging, and verification
- **What I asked:** Help me review the Build 4 implementation, investigate test issues, verify payment and cancellation behaviour, and confirm that the API meets the acceptance requirements.
- **What came back:** Step-by-step code review, debugging guidance, additional regression coverage, and verification of event ownership, attendee ownership, payment handling, booking cancellation, and API responses.
- **What was wrong (or "nothing"):** An API test initially assumed that the event search response was a plain array, but the API returns an object containing an `events` array. This was corrected. A search mapping callback was also corrected to avoid passing the array index as the `includeTiers` argument. Payment handling was tightened so only an explicit successful gateway response marks a booking as paid. The duplicate-payment test was strengthened to check that a second sequential attempt does not call the gateway again. The full test suite subsequently passed with 109 tests.

## Build 5

### Prompt 1: SQLite persistence and repository implementation
- **What I asked:** Help me implement Build 5 according to `docs/build-5.md`, including the SQLite database schema, database connection, SQLite repository, seed script, persistent server storage, and compatibility with the existing service layer.
- **What came back:** Guidance and JavaScript implementations for the SQLite schema, database connection, repository methods, seed script, server integration, and package scripts. The implementation used Node.js's built-in `node:sqlite` module.
- **What was wrong (or "nothing"):** The existing services needed to work with the new SQLite repository without changing their business logic. The repository implementation was reviewed and adjusted to maintain compatibility with the existing methods. Reference lookup validation and code formatting were also corrected.

### Prompt 2: Reproducing and fixing the overselling problem
- **What I asked:** Help me reproduce the last-ticket overselling problem using 50 booking attempts, then fix it using an atomic SQL inventory update. Add a test proving that only one booking succeeds when one seat remains.
- **What came back:** A controlled demonstration of the old read-check-save approach, an SQLite implementation using a conditional atomic UPDATE, and an automated test checking the results of 50 booking attempts.
- **What was wrong (or "nothing"):** The old approach demonstrated that 50 bookings could be recorded against one available seat. The corrected SQLite approach allowed only one booking and rejected the other 49 with `SOLD_OUT`. The demonstration and test were reviewed to verify the inventory and booking counts.

### Prompt 3: Code review, debugging, and final verification
- **What I asked:** Help me review the Build 5 implementation, check the database schema and repository, verify seed data and persistence after a server restart, run the complete test suite, and confirm that the overselling fix works.
- **What came back:** Step-by-step code review, debugging guidance, corrections to input validation and formatting, and guidance for testing SQLite persistence, inventory reservations, and the complete backend.
- **What was wrong (or "nothing"):** The final automated test run passed all 112 tests with zero failures. The overselling demonstration showed 50 successful bookings with the old approach and only one successful booking with the atomic SQL approach. The six seeded events were also confirmed to remain available after a server restart.

## Build 6

### Prompt 1: React frontend implementation and testing
- **What I asked:** Help me implement Build 6 using the approved React/Vite frontend, including event browsing, searching, filtering, sorting, event details, booking, mock checkout, ticket confirmation, QR codes, and role-based navigation.
- **What came back:** A React/Vite frontend implementation with reusable components, mock API integration, event browsing and booking screens, cardless mock checkout, QR ticket confirmation, and role-specific navigation.
- **What was wrong (or "nothing"):** A role-switch redirect issue was identified and fixed. The existing mock event data, images, demo accounts, and credentials were preserved. All 22 frontend tests passed, and the production build completed successfully.

## Build 7

### Prompt 1: Authentication, authorization, and backend testing
- **What I asked:** Help me implement Build 7 authentication and authorization using JavaScript, including password hashing, HS256 tokens, signup, login, role-based guards, protected API routes, database user accounts, and automated tests.
- **What came back:** JavaScript implementations for password hashing, token signing and verification, authentication services, authorization guards, SQLite user persistence, protected API routes, and authentication tests.
- **What was wrong (or "nothing"):** The booking ownership instructions contained a discrepancy: the implementation prompt specified NOT_FOUND, while the S13 acceptance criteria specified FORBIDDEN. FORBIDDEN was retained to follow the explicit S13 acceptance criteria. Frontend integration remains outstanding.

## Build 8

### Prompt 1: Refunds, waitlist, booking expiry, and backend tests
- **What I asked:** Help me implement Build 8, including a controllable clock, the time-based refund policy, paid-booking cancellation, exactly-once seat release, FIFO waitlist offers with timed expiry, pending-booking expiry, maintenance jobs, and automated tests.
- **What came back:** Implementations for the clock, refund policy, mock payment gateway refund, booking cancellation, seat and waitlist services, SQLite and in-memory repository operations, pending-booking expiry, maintenance scheduling, API routes, and automated tests.
- **What was wrong (or "nothing"):** The in-memory repository initially had a seat-count consistency issue, and a SQLite waitlist-index definition had an incorrectly escaped quote. Both were corrected. The Build 8 backend test run subsequently passed all 149 tests.

### Prompt 2: Build 8 verification and remaining acceptance criteria
- **What I asked:** Help verify the refund boundaries, repeated cancellation protection, FIFO waitlist order, expired-offer handoff, pending-booking expiry, and the remaining website requirements.
- **What came back:** Backend test coverage and verification guidance for refund calculations, seat release, waitlist offer expiry, and pending-booking holds. The pending-booking hold duration was set to 7 minutes.
- **What was wrong (or "nothing"):** The backend test suite passed. At the time of this review, the frontend requirements for refund preview and joining a sold-out tier had not been fully verified, and the instructor's debugging exercise write-up could not be completed because `docs/debugging-exercise.md` was not available. These were recorded as outstanding rather than marked complete.

## Build 9

### Prompt 1: Signed QR tickets, staff check-in, and security
- **What I asked:** Help me implement Build 9, including HMAC-SHA256 ticket tokens, QR ticket payloads, staff-only check-in, forged and duplicate scan rejection, protection against simultaneous scans, security headers, IP-based rate limiting, environment secret configuration, and automated tests.
- **What came back:** Ticket-token signing and verification, check-in services and API routes, SQLite and in-memory check-in support, frontend QR and staff check-in integration, security headers, rate limiting, a security checklist, environment example configuration, and a GitHub Actions workflow.
- **What was wrong (or "nothing"):** The check-in integration needed to support both the existing booking-reference field and the ticketId field. The backend and frontend API handling were aligned, and tests were added for ticket ID validation and individual mock ticket check-in. The implementation preserves signed QR validation and atomic duplicate-scan protection.

### Prompt 2: Security review and automated verification
- **What I asked:** Help me test forged tokens, wrong-event scans, unauthorized roles, cancelled or refunded bookings, duplicate scans, simultaneous scans, and the automated test workflow.
- **What came back:** Additional backend and frontend tests, security-related implementation checks, and guidance for verifying the CI workflow.
- **What was wrong (or "nothing"):** The backend test suite passed all 171 tests. The frontend suite passed all 30 tests, and the frontend production build completed successfully. The GitHub Actions workflow was added for pushes and pull requests, but a successful run on GitHub has not yet been verified. The complete browser demonstration path also remains to be confirmed.

### Prompt 3: Ticket ID check-in extension
- **What I asked:** Allow staff to check in using a ticket ID as well as a booking reference, and add tests for individual ticket check-in in the mock API.
- **What came back:** Backend and frontend API support for ticketId, mock support for checking in individual tickets, updated manual check-in input, and tests for valid, repeated, and unknown ticket IDs.
- **What was wrong (or "nothing"):** The real backend currently uses the booking reference as its synthesized ticket ID, rather than storing separate ticket IDs for every ticket in a multi-ticket booking. The implementation was kept consistent with that existing data model. The frontend test suite passed all 30 tests after the additional mock tests were added.

## Running the project and persistence debugging

### Starting the backend and frontend
- **Backend:** From the project root, run `npm start`. The backend runs at `http://localhost:3000`.
- **Frontend:** From the project root, open a second terminal and run `npm run dev --prefix frontend`. Vite serves the frontend at `http://localhost:5173`.
- **Why this command:** The frontend is a separate Vite application inside the `frontend` directory. Running `npm run dev` from the project root was not the working command. The Vite development server proxies API requests to the backend.

### Older bookings could not be cancelled before the persistence fix
- **What happened:** When we attempted to cancel older bookings, the application displayed the message: `We couldn't find that`.
- **What we changed:** We implemented the persistence fix.
- **What was wrong (or "nothing"):** Before the fix, cancellation could not successfully find and process those older booking records. After the persistence fix, we were still not able to cancel the previously affected bookings. They are stuck.
- **Result:** The issue was not fully resolved.

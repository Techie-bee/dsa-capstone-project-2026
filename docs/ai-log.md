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

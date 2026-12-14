# DoorList frontend 

Frontend for the Event Ticketing and Booking capstone. React 19 + Vite. 

## Put it in your repo (Build 6)

```bash
git clone repo
cd das-2026-capstone-project
cd frontend
npm install        # this folder has its own package.json; the backend stays dependency-free
npm run dev        # http://localhost:5173, runs on mock data
npm test           # overselling, refund, waitlist and countdown tests
```

Then: add your review notes to `docs/ai-log.md`, commit, push, open a pull request into `main`.
Do not push straight to `main`.

## Flow

`/` is a public landing page. After login, attendees go to `/events` (organizers to `/organizer`, staff to `/staff`).
The events page has a City filter that remembers your last choice. It needs a `city` on each event; the mock has one, and the real API may not (ask your instructor).

## Demo logins (mock mode, password `password`)

| Role | Email |
|---|---|
| Attendee | ada@example.com |
| Organizer | organizer@example.com |
| Staff | staff@example.com |

Things to try:
- **Overselling:** Lagos Jazz Night, "VIP table" has 1 seat left. Book it, then try again.
- **Waitlist:** Product Design Workshop, "Standard" is sold out. Join the waitlist, then see your position on My tickets.
- **Countdown:** book anything, then watch the 5-minute hold on the checkout page.
- **Refund:** pay for a ticket, open My tickets, press Cancel. The refund amount comes from the (mock) server.
- **Declined card:** use a card number ending in 0002.
- **Staff check-in:** pay as Ada, copy the code under a ticket's QR, log in as staff, paste it at Check-in for "Lagos Jazz Night". Paste it twice (already used) or edit it (forged).

## Build 7: switch to the real API

1. Start the backend (`npm start` in the repo root, port 3000) and open http://localhost:3000/docs.
2. In `src/api/http.js`, fix the `ROUTES` table and `normalizeError` to match the real routes and error shape.
   **The paths in there are guesses.** That table is the only file to touch.
3. Create `frontend/.env.local` with `VITE_API_MODE=http` and restart `npm run dev`.
   Vite forwards `/api` to port 3000 (see `vite.config.js`). If the real routes have no `/api` prefix, add the `rewrite` line shown in that file.
4. If the backend returns the session as a token in JSON instead of a cookie, keep it in memory in `http.js`
   (add an `Authorization` header). Do not put it in localStorage.

If the real API's response shapes differ from the mock, the Zod schemas in `src/api/schemas.js` will fail loudly and tell you which field.

## Map

```
src/api/        mock.js (in-memory), http.js (real), client.js (picks one), schemas.js, errors.js
src/auth/       AuthContext (Context + useReducer), RequireRole, login/signup page
src/lib/        money.js (whole kobo), useCountdown.js (server-timestamp countdown)
src/features/   events, checkout, tickets (bookings, cancel, waitlist), organizer, staff
src/test/       Vitest tests
```

## 🔌 Hybrid Integration (Builds 1–5 Connected)

The frontend has been successfully connected to the real Build 1–5 backend using a **hybrid mode**. It uses the real SQLite API for browsing, searching, booking, and paying. It falls back to the mock data for unbuilt features (Auth, Organizer, Staff, Waitlists, Refunds).

**How to test the connected app:**
1. In the repo root, start the backend and seed the database: 
   ```bash
   npm run seed
   npm start
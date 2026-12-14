# AI log (frontend)

## frontend on mock datan the frontend and backend), you should log it under a new section for **Build 6 / Integration**.

Here is the exact text you can copy and paste at the very bottom of your `docs/ai-log.md` file:


## 

## Frontend Integration (Build 1–5 Connection)

### Prompt 1: Connect frontend to backend
- **What I asked:** Connect the Build 6 frontend to the real Build 1–5 backend without touching the backend code, and without breaking the unbuilt Build 7–9 features (Auth, Organizer, Waitlists) that only exist in mock data.
- **What came back:** A hybrid routing setup in `client.js` that routes Build 1–5 endpoints to the real HTTP API and everything else to the mock API. 
- **What was wrong (or "nothing"):** The frontend and backend spoke different languages. The backend returns `priceCents`, `seatsLeft`, and `reference`, while the frontend expects `priceKobo`, `left`, and `ref`. I had to build "normalizer" functions in `http.js` to translate the backend data into what the frontend expects.

### Prompt 2: Fix Auth and Checkout
- **What I asked:** Fix the crash on page load and the blank fields on the checkout page.
- **What came back:** Updates to `AuthContext.jsx` to look for a local `userId` (bypassing the missing `/api/auth/me` route), and updates to `CheckoutPage.jsx` to fetch the event details to resolve the missing `tierName` and `eventTitle`.
- **What was wrong (or "nothing"):** The list pages (`EventsPage.jsx` and `Landing.jsx`) were crashing because they tried to map over `e.tiers`, but the backend's list route doesn't return tiers, only summary fields like `minPriceCents`. I changed those pages to use the summary fields directly. Also, the backend requires an `x-user-id` header for bookings, so I injected that into the `fetch` request in `http.js`.

### Prompt 3: Handle unbuilt features safely
- **What I asked:** Make sure pages that rely on Build 7–9 features (like "My Tickets" and Waitlists) don't crash the app when clicked.
- **What came back:** I left those specific API calls pointing to the mock data so they still function visually without hitting the backend's 404s.
- **What was wrong (or "nothing"):** Initially, clicking "My Tickets" crashed because the waitlist data was undefined. Because we can't touch the backend to build the waitlist route, I had to ensure the frontend gracefully degrades.

***

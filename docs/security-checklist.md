# Security Checklist

- [x] Ticket codes are signed and verified with HMAC-SHA256.
- [x] Ticket signing uses a separate secret from login tokens.
- [x] Ticket token payloads contain only the booking reference and issue time.
- [x] Ticket signatures are compared using a constant-time comparison.
- [x] Only staff accounts can check in tickets.
- [x] Ticket check-in rejects invalid, wrong-event, cancelled, refunded, and previously used tickets.
- [x] SQLite uses one conditional UPDATE to prevent duplicate simultaneous check-ins.
- [x] Security headers include Content-Security-Policy, X-Content-Type-Options, and Referrer-Policy.
- [x] Login and check-in requests are rate-limited per IP.
- [x] Automated tests cover ticket forgery, duplicate scans, role restrictions, cancellation, and simultaneous scans.
- [x] GitHub Actions runs npm test on pushes and pull requests.

## Secret handling

- Set JWT_SECRET and TICKET_TOKEN_SECRET through environment variables.
- Use different, randomly generated secrets of at least 32 characters.
- Never commit real secrets to Git.
- Use .env.example as a template only.

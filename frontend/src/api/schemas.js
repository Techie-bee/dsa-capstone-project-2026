import { z } from 'zod';

export const tierSchema = z.object({ id: z.string(), name: z.string(), priceKobo: z.number().int(), capacity: z.number().int(), sold: z.number().int(), left: z.number().int() });
export const eventSchema = z.object({ id: z.string(), title: z.string(), category: z.string(), venue: z.string(), city: z.string().optional(), startsAt: z.string(), tiers: z.array(tierSchema) }).passthrough();
export const userSchema = z.object({ id: z.string(), name: z.string(), email: z.string(), role: z.enum(['attendee', 'organizer', 'staff']) });
export const bookingSchema = z.object({
  id: z.string(), ref: z.string(), status: z.enum(['PENDING_PAYMENT', 'PAID', 'CANCELLED', 'EXPIRED']),
  totalKobo: z.number().int(), quantity: z.number().int(), expiresAt: z.string().optional(), serverNow: z.string().optional(),
  tickets: z.array(z.object({ id: z.string(), payload: z.string(), used: z.boolean() })).default([]),
}).passthrough();

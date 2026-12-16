import { z } from 'zod';

// Money is whole minor units (kobo/cents). Both names accepted; pages use priceCents.
export const tierSchema = z.object({
  id: z.string(),
  name: z.string(),
  priceCents: z.number().int(),
  capacity: z.number().int().optional(),
  sold: z.number().int().optional(),
  left: z.number().int(),
}).passthrough();

// List events have summary fields only (no tiers); detail events have tiers.
export const eventSchema = z.object({
  id: z.string(),
  title: z.string(),
  category: z.string().default(''),
  venue: z.string(),
  city: z.string().optional(),
  startsAt: z.string(),
  tiers: z.array(tierSchema).nullish(),
  // list-page summary fields (optional)
  minPriceCents: z.number().int().optional(),
  seatsLeft: z.number().int().optional(),
}).passthrough();

export const userSchema = z.object({
  id: z.string(),
  name: z.string().optional(),
  email: z.string(),
  role: z.enum(['attendee', 'organizer', 'staff']),
}).passthrough();

export const bookingSchema = z.object({
  id: z.string(),
  ref: z.string(),
  status: z.enum(['PENDING_PAYMENT', 'PAID', 'CHECKED_IN', 'CANCELLED', 'EXPIRED']),
  totalKobo: z.number().int(),
  quantity: z.number().int(),
  expiresAt: z.string().optional(),
  serverNow: z.string().optional(),
  tickets: z.array(z.object({ id: z.string(), payload: z.string(), used: z.boolean() })).default([]),
}).passthrough();
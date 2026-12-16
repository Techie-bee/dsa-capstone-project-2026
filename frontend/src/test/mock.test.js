import { describe, expect, it } from 'vitest';
import { createMockApi, OFFER_MS } from '../api/mock.js';

const setup = () => {
  let now = Date.now();
  const api = createMockApi({ latency: 0, clock: () => now });
  return { api, advance: (ms) => { now += ms; } };
};
const card = { number: '4242424242424242' };

describe('overselling', () => {
  it('lets exactly one of 50 simultaneous buyers take the last seat', async () => {
    const { api } = setup();
    await api.login({ email: 'ada@example.com', password: 'password' });
    const results = await Promise.allSettled(Array.from({ length: 50 }, () => api.book({ eventId: 'e1', tierId: 't2', quantity: 1 })));
    expect(results.filter((r) => r.status === 'fulfilled')).toHaveLength(1);
    expect(results.filter((r) => r.reason?.code === 'SOLD_OUT')).toHaveLength(49);
  });
});

describe('refunds', () => {
  it('rejects a stale refund amount and releases seats exactly once', async () => {
    const { api, advance } = setup();
    await api.login({ email: 'ada@example.com', password: 'password' });
    const b = await api.book({ eventId: 'e1', tierId: 't1', quantity: 2 });
    await api.pay({ bookingId: b.id, card });
    const first = await api.refundPreview(b.id);
    advance(4 * 86400000); // closer to the event, so the percentage drops
    await expect(api.cancel({ bookingId: b.id, confirmRefundKobo: first.refundKobo })).rejects.toMatchObject({ code: 'REFUND_CHANGED' });
    const second = await api.refundPreview(b.id);
    expect(second.refundKobo).toBeLessThan(first.refundKobo);
    const before = (await api.getEvent('e1')).tiers[0].left;
    await api.cancel({ bookingId: b.id, confirmRefundKobo: second.refundKobo });
    await expect(api.cancel({ bookingId: b.id, confirmRefundKobo: 0 })).rejects.toMatchObject({ code: 'ALREADY_CANCELLED' });
    expect((await api.getEvent('e1')).tiers[0].left).toBe(before + 2);
  });
});

describe('waitlist', () => {
  it('offers a freed seat to the longest-waiting person, then passes it on when the offer expires', async () => {
    const { api, advance } = setup();
    const as = async (n) => { await api.logout(); return api.login({ email: `${n}@x.com`, password: 'pw' }); };
    for (const n of ['eze', 'gina', 'ada2', 'fola']) { await api.logout(); await api.signup({ name: n, email: `${n}@x.com`, password: 'pw' }); }
    await as('eze'); const e = await api.book({ eventId: 'e2', tierId: 't4', quantity: 1 }); await api.pay({ bookingId: e.id, card });
    await as('gina'); const g = await api.book({ eventId: 'e2', tierId: 't4', quantity: 2 }); await api.pay({ bookingId: g.id, card });
    await as('ada2'); await api.joinWaitlist({ eventId: 'e2', tierId: 't4' });
    await as('fola'); await api.joinWaitlist({ eventId: 'e2', tierId: 't4' });
    await as('eze'); const p = await api.refundPreview(e.id); await api.cancel({ bookingId: e.id, confirmRefundKobo: p.refundKobo });
    await as('ada2'); expect((await api.myWaitlist())[0].status).toBe('OFFERED');
    await as('fola'); expect((await api.myWaitlist())[0]).toMatchObject({ status: 'WAITING', position: 1 });
    advance(OFFER_MS + 1000);
    expect((await api.myWaitlist())[0].status).toBe('OFFERED');
  });
});

describe('city filter', () => {
  it('lists only events in the chosen city', async () => {
    const { api } = setup();
    const abuja = await api.listEvents({ city: 'Abuja' });
    expect(abuja.map((e) => e.title)).toEqual(['Abuja Startup Mixer']);
    expect((await api.listEvents({ city: 'Lagos' })).length).toBe(3);
  });
});


describe('event search filters and sorting', () => {
  it('includes events on both the start and end dates', async () => {
    const { api } = setup();
    const event = (await api.listEvents({})).find((e) => e.id === 'e3');
    const date = event.startsAt.slice(0, 10);

    const results = await api.listEvents({ from: date, to: date });

    expect(results.map((e) => e.id)).toEqual(['e3']);
  });

  it('filters by maximum cheapest ticket price, including the price boundary', async () => {
    const { api } = setup();

    const results = await api.listEvents({ maxPriceCents: 300000 });

    expect(results.map((e) => e.id)).toEqual(['e2', 'e4', 'e5']);
  });

  it('sorts events by remaining seats, highest first', async () => {
    const { api } = setup();

    const results = await api.listEvents({ sort: 'availability' });

    expect(results.map((e) => e.id)).toEqual(['e5', 'e1', 'e4', 'e3', 'e2']);
  });
});

describe('organizer events', () => {
  const draft = (over = {}) => ({ title: 'Test Gig', category: 'Music', city: 'Lagos', venue: 'Hall', startsAt: new Date(Date.now() + 20 * 86400000).toISOString(), tiers: [{ name: 'General', priceCents: 100000, capacity: 5 }], ...over });
  const asOrganizer = async (api, email = 'organizer@example.com') => { await api.login({ email, password: 'password' }); return api; };

  it('keeps a new event hidden until it is published', async () => {
    const { api } = setup();
    await asOrganizer(api);
    const e = await api.createEvent(draft());
    expect(e.published).toBe(false);
    expect((await api.listEvents({})).some((x) => x.id === e.id)).toBe(false);
    await api.setPublished({ id: e.id, published: true });
    expect((await api.listEvents({})).some((x) => x.id === e.id)).toBe(true);
  });

  it('rejects bad input: past start, no tiers, negative price', async () => {
    const { api } = setup();
    await asOrganizer(api);
    await expect(api.createEvent(draft({ startsAt: new Date(Date.now() - 1000).toISOString() }))).rejects.toMatchObject({ code: 'INVALID_EVENT' });
    await expect(api.createEvent(draft({ tiers: [] }))).rejects.toMatchObject({ code: 'INVALID_EVENT' });
    await expect(api.createEvent(draft({ tiers: [{ name: 'A', priceCents: -5, capacity: 5 }] }))).rejects.toMatchObject({ code: 'INVALID_EVENT' });
  });

  it("won't cut seats below what is sold or remove a tier that has sales", async () => {
    const { api } = setup();
    await asOrganizer(api);
    const [jazz] = (await api.organizerEvents()).filter((e) => e.id === 'e1');
    const regular = jazz.tiers.find((t) => t.id === 't1'); // 42 sold
    const keep = (cap) => jazz.tiers.map((t) => ({ id: t.id, name: t.name, priceCents: t.priceCents, capacity: t.id === 't1' ? cap : t.capacity }));
    await expect(api.updateEvent({ ...jazz, tiers: keep(10) })).rejects.toMatchObject({ code: 'INVALID_EVENT' });
    await expect(api.updateEvent({ ...jazz, tiers: keep(regular.capacity).filter((t) => t.id !== 't1') })).rejects.toMatchObject({ code: 'INVALID_EVENT' });
    const ok = await api.updateEvent({ ...jazz, tiers: keep(120) });
    expect(ok.tiers.find((t) => t.id === 't1').capacity).toBe(120);
  });

  it("stops one organizer editing another's event", async () => {
    const { api } = setup();
    await asOrganizer(api, 'organizer2@example.com');
    await expect(api.setPublished({ id: 'e1', published: false })).rejects.toMatchObject({ code: 'NOT_FOUND' });
    expect(await api.organizerEvents()).toHaveLength(0);
  });
});


describe('mock staff check-in', () => {
  const asStaff = (api) => api.login({
    email: 'staff@example.com',
    password: 'password'
  });

  it('checks in a paid booking using its booking reference', async () => {
    const { api } = setup();
    await api.login({ email: 'ada@example.com', password: 'password' });
    const booking = await api.book({ eventId: 'e1', tierId: 't1', quantity: 1 });
    await api.pay({ bookingId: booking.id, card });
    await asStaff(api);

    await expect(api.scan({
      eventId: 'e1',
      ticketReference: booking.ref
    })).resolves.toMatchObject({ result: 'VALID' });
  });

  it('normalizes spaces and lowercase letters in a booking reference', async () => {
    const { api } = setup();
    await api.login({ email: 'ada@example.com', password: 'password' });
    const booking = await api.book({ eventId: 'e1', tierId: 't1', quantity: 1 });
    await api.pay({ bookingId: booking.id, card });
    await asStaff(api);

    await expect(api.scan({
      eventId: 'e1',
      ticketReference: `  ${booking.ref.toLowerCase()}  `
    })).resolves.toMatchObject({ result: 'VALID' });
  });

  it('rejects an unknown booking reference', async () => {
    const { api } = setup();
    await asStaff(api);

    await expect(api.scan({
      eventId: 'e1',
      ticketReference: 'BK-UNKNOWN'
    })).resolves.toMatchObject({ result: 'FORGED' });
  });

  it('rejects a booking that has not been paid', async () => {
    const { api } = setup();
    await api.login({ email: 'ada@example.com', password: 'password' });
    const booking = await api.book({ eventId: 'e1', tierId: 't1', quantity: 1 });
    await asStaff(api);

    await expect(api.scan({
      eventId: 'e1',
      ticketReference: booking.ref
    })).resolves.toMatchObject({ result: 'FORGED' });
  });

  it('rejects a booking reference after that booking has been checked in', async () => {
    const { api } = setup();
    await api.login({ email: 'ada@example.com', password: 'password' });
    const booking = await api.book({ eventId: 'e1', tierId: 't1', quantity: 2 });
    await api.pay({ bookingId: booking.id, card });
    await asStaff(api);

    await api.scan({ eventId: 'e1', ticketReference: booking.ref });

    await expect(api.scan({
      eventId: 'e1',
      ticketReference: booking.ref
    })).resolves.toMatchObject({ result: 'ALREADY_USED' });
  });

  it('checks in an individual ticket using its ticket ID', async () => {
    const { api } = setup();
    await api.login({ email: 'ada@example.com', password: 'password' });
    const booking = await api.book({ eventId: 'e1', tierId: 't1', quantity: 2 });
    const paidBooking = await api.pay({ bookingId: booking.id, card });
    await asStaff(api);

    const firstTicketId = paidBooking.tickets[0].id;
    const secondTicketId = paidBooking.tickets[1].id;

    await expect(api.scan({ eventId: 'e1', ticketId: firstTicketId })).resolves.toMatchObject({ result: 'VALID' });
    await expect(api.scan({ eventId: 'e1', ticketId: firstTicketId })).resolves.toMatchObject({ result: 'ALREADY_USED' });
    await expect(api.scan({ eventId: 'e1', ticketId: secondTicketId })).resolves.toMatchObject({ result: 'VALID' });
  });

  it('rejects an unknown ticket ID', async () => {
    const { api } = setup();
    await asStaff(api);
    await expect(api.scan({ eventId: 'e1', ticketId: 'tk-unknown' })).resolves.toMatchObject({ result: 'FORGED' });
  });
  it('continues to accept valid signed QR ticket payloads', async () => {
    const { api } = setup();
    await api.login({ email: 'ada@example.com', password: 'password' });
    const booking = await api.book({ eventId: 'e1', tierId: 't1', quantity: 1 });
    const paidBooking = await api.pay({ bookingId: booking.id, card });
    await asStaff(api);

    await expect(api.scan({
      eventId: 'e1',
      payload: paidBooking.tickets[0].payload
    })).resolves.toMatchObject({ result: 'VALID' });
  });
});

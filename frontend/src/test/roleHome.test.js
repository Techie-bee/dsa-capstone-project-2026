import { describe, expect, it } from 'vitest';
import { getRoleRedirect } from '../lib/roleHome.js';

describe('role-based login redirects', () => {
  it('sends an attendee to their home when the previous route was for an organizer', () => {
    expect(getRoleRedirect('attendee', '/organizer')).toBe('/events');
  });

  it('sends an organizer to their home when the previous route was for an attendee', () => {
    expect(getRoleRedirect('organizer', '/events')).toBe('/organizer');
  });

  it('sends staff to their home when the previous route was for an organizer', () => {
    expect(getRoleRedirect('staff', '/organizer')).toBe('/staff');
  });

  it('preserves a valid destination within the attendee area', () => {
    expect(getRoleRedirect('attendee', '/me')).toBe('/me');
  });

  it('preserves a valid destination within the organizer area', () => {
    expect(getRoleRedirect('organizer', '/organizer/new')).toBe('/organizer/new');
  });

  it('preserves a valid destination within the staff area', () => {
    expect(getRoleRedirect('staff', '/staff')).toBe('/staff');
  });

  it('sends an unknown role to the fallback home page', () => {
  expect(getRoleRedirect('unknown', '/organizer')).toBe('/');
});
});

/**
 * Parses opening hours strings like "10:00-23:00" or overnight "18:00-02:00".
 */
export function parseOpenHours(openHours: string): { openMin: number; closeMin: number } | null {
  const match = openHours.trim().match(/^(\d{1,2}):(\d{2})\s*-\s*(\d{1,2}):(\d{2})$/);
  if (!match) return null;
  const openH = Number(match[1]);
  const openM = Number(match[2]);
  const closeH = Number(match[3]);
  const closeM = Number(match[4]);
  if (openH > 23 || closeH > 23 || openM > 59 || closeM > 59) return null;
  return {
    openMin: openH * 60 + openM,
    closeMin: closeH * 60 + closeM,
  };
}

export function getMinutesInTimezone(date: Date, timeZone = 'Asia/Kolkata'): number {
  const formatter = new Intl.DateTimeFormat('en-GB', {
    timeZone,
    hour: '2-digit',
    minute: '2-digit',
    hour12: false,
  });
  const parts = formatter.formatToParts(date);
  const hour = Number(parts.find((p) => p.type === 'hour')?.value ?? '0') % 24;
  const minute = Number(parts.find((p) => p.type === 'minute')?.value ?? '0');
  return hour * 60 + minute;
}

export function isWithinOpenHours(
  openHours: string,
  now: Date = new Date(),
  timeZone = 'Asia/Kolkata',
): boolean {
  const parsed = parseOpenHours(openHours);
  if (!parsed) return true;
  const currentMin = getMinutesInTimezone(now, timeZone);

  if (parsed.openMin <= parsed.closeMin) {
    return currentMin >= parsed.openMin && currentMin < parsed.closeMin;
  }
  // Overnight window, e.g. 18:00-02:00
  return currentMin >= parsed.openMin || currentMin < parsed.closeMin;
}

export function checkRestaurantAvailability(
  restaurant: { name: string; isOpen: boolean; openHours: string },
  options: { now?: Date; timeZone?: string; hoursMode?: 'strict' | 'is_open_only' } = {},
): { open: boolean; reason?: string; withinHours: boolean } {
  const hoursMode = options.hoursMode ?? 'strict';
  const withinHours = isWithinOpenHours(
    restaurant.openHours,
    options.now ?? new Date(),
    options.timeZone ?? 'Asia/Kolkata',
  );

  if (!restaurant.isOpen) {
    return {
      open: false,
      withinHours,
      reason: `${restaurant.name} is currently closed and not accepting orders.`,
    };
  }

  if (hoursMode === 'strict' && !withinHours) {
    return {
      open: false,
      withinHours: false,
      reason: `${restaurant.name} is outside its opening hours (${restaurant.openHours} IST).`,
    };
  }

  return { open: true, withinHours };
}

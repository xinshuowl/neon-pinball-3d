// Presentation only: don't infer hits, objectives or ball paths from position.
export function objectiveFor(s) {
  if (s.status !== 'live' || s.tilt || !s.ball.visible) return '';
  if (s.mode === 1) {
    if (s.mission === 'Re-Fuel Ship') return 'fuel';
    if (!s.fuel) return '';
    if (s.selected) return /^Launch Ramp To Accept/.test(s.mission) ? 'accept' : '';
    return s.mission === 'Hit Mission Targets To Select Mission' ? 'select' : '';
  }
  if (s.mode > 1 && s.mode < 32) return 'circuit';
  return '';
}

export function objectiveLamp(s, objective, id) {
  switch (objective) {
    case 'select':
      // lite101–103 are in front of a_targ13–15, respectively.
      return id >= 101 && id <= 103 && !!s.targets[id - 89];
    case 'accept':
      return id >= 54 && id <= 56;
    case 'circuit':
      // Steady inserts can show rank, rewards or other unlocked shots. Only
      // the active engine guide circuit qualifies; keep it legible between blinks.
      return id >= 300 && id <= 322 && !!s.flashing[id];
    default:
      return false;
  }
}

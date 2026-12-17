// Generate only presentation events. No points, ranks, mission counters or
// physics are simulated here. Fresh sessions seed the edge detector silently.
export function eventsBetween(prev, s) {
  if (!prev || s.status === 'intro' || s.score < prev.score || s.player !== prev.player) return [];
  const e = [];
  if (prev.status === 'ready' && s.status === 'live') e.push('launch');
  if (s.status !== prev.status && s.status === 'drain') e.push('drain');
  if (s.status === 'over') return prev.status === 'over' ? [] : ['over'];
  if (prev.status === 'over' || prev.status === 'intro') return [];
  // The upper return hole changes fields directly (4 -> 1), without a
  // transfer frame. The climb and its hand-off to the bridge are one trip.
  const travelling = prev.status === 'live' && s.status === 'live';
  if (
    (s.status === 'transfer' && prev.status === 'live') ||
    (travelling && prev.ball.field === 4 && s.ball.field === 1)
  )
    e.push('portal');
  if (travelling && prev.ball.field === 1 && (s.ball.field === 2 || s.ball.field === 4)) e.push('ramp');
  if (
    s.rank > prev.rank &&
    prev.rank > 0 &&
    ['live', 'transfer'].includes(s.status) &&
    (prev.mode > 1 || /^Promotion to /.test(s.mission))
  )
    e.push('promotion');
  if (s.selected && s.fuel !== 0 && (s.selected !== prev.selected || prev.fuel === 0)) e.push('select');
  if (s.mode > 1 && s.mode <= 18 && prev.mode === 1) e.push('accept');
  // Losing the last fuel lamp also returns to selection, sometimes in the
  // same frame as an unrelated award. Never infer success from score alone.
  const finished = s.mode === 1 && prev.mode > 1 && prev.mode < 32 && ['live', 'transfer'].includes(s.status);
  const advanced = s.progress > prev.progress || s.rank > prev.rank || /^Mission Completed/.test(s.mission);
  if (finished && advanced && s.mission !== 'Mission Aborted') e.push('complete');
  if (s.flippers.some((x, j) => x > 0 && prev.flippers[j] === 0)) e.push('flip');
  if (
    (travelling || (prev.status === 'ready' && s.status === 'ready')) &&
    s.flippers.some((x, j) => x === 0 && prev.flippers[j] > 0)
  )
    e.push('return');
  if (s.bumpers.some((x, j) => x && !prev.bumpers[j])) e.push('bumper');
  if (s.slings.some((x, j) => x && !prev.slings[j])) e.push('sling');
  if (s.targets.some((x, j) => !x && prev.targets[j])) e.push('target');
  if (s.kickers?.some((x, j) => x && !prev.kickers?.[j])) e.push('kick');
  if (s.flags.some((x, j) => x !== prev.flags[j])) e.push('flag');
  return e;
}

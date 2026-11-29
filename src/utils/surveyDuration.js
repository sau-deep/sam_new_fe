export const durationTitle = 'Fill Duration (min:sec)';

export function formatDuration(seconds) {
  if (!Number.isInteger(seconds) || seconds < 0) return '';
  return `${Math.floor(seconds / 60)}:${String(seconds % 60).padStart(2, '0')}`;
}

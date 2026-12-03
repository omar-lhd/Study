export const LEVEL_THRESHOLDS = [0, 100, 250, 450, 700, 1000, 1400, 1900, 2500, 3200] as const
export const RANK_THRESHOLDS = [
  { minimumXp: 5000, key: 'master' },
  { minimumXp: 2000, key: 'mentor' },
  { minimumXp: 750, key: 'scholar' },
  { minimumXp: 250, key: 'focused' },
  { minimumXp: 0, key: 'newcomer' },
] as const
export function getProgressionLevel(xp: number): number {
  const safeXp = Number.isFinite(xp) ? Math.max(0, xp) : 0
  let level = 1
  for (let index = 1; index < LEVEL_THRESHOLDS.length; index += 1) {
    if (safeXp < (LEVEL_THRESHOLDS[index] ?? Number.POSITIVE_INFINITY)) break
    level = index + 1
  }
  return level
}
export function getProgressionRank(xp: number): (typeof RANK_THRESHOLDS)[number]['key'] {
  const safeXp = Number.isFinite(xp) ? Math.max(0, xp) : 0
  return RANK_THRESHOLDS.find(rank => safeXp >= rank.minimumXp)?.key ?? 'newcomer'
}
export function getLevelProgress(xp: number): { current: number; next: number; progress: number } {
  const safeXp = Number.isFinite(xp) ? Math.max(0, xp) : 0
  const level = getProgressionLevel(safeXp)
  const current = LEVEL_THRESHOLDS[level - 1] ?? 0
  const next = LEVEL_THRESHOLDS[level] ?? current
  return { current, next, progress: next === current ? 100 : Math.min(100, Math.max(0, ((safeXp - current) / (next - current)) * 100)) }
}

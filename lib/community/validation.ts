export type TeamDetails = { name: string; description: string }
export type ChallengeDetails = { title: string; description: string; startsAt: string; endsAt: string }

export function validateTeamDetails(input: TeamDetails) {
  const name = input.name.trim()
  const description = input.description.trim()
  if (name.length < 2 || name.length > 60 || description.length > 600) {
    throw new Error('TEAM_DETAILS_INVALID')
  }
  return { name, description }
}

export function validateChallengeDetails(input: ChallengeDetails) {
  const title = input.title.trim()
  const description = input.description.trim()
  const startsAt = Date.parse(input.startsAt)
  const endsAt = Date.parse(input.endsAt)
  if (title.length < 2 || title.length > 100 || description.length > 1000
      || !Number.isFinite(startsAt) || !Number.isFinite(endsAt) || endsAt <= startsAt) {
    throw new Error('CHALLENGE_DETAILS_INVALID')
  }
  return {
    title,
    description,
    startsAt: new Date(startsAt).toISOString(),
    endsAt: new Date(endsAt).toISOString(),
  }
}

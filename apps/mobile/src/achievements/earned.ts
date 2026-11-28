import type { Achievement, AchievementAward } from "../api";

export function earnedAchievements(achievements?: Achievement[], awards?: AchievementAward[]) {
  const dates = new Map<number, string>();
  for (const award of awards ?? []) {
    const date =
      award.updated_at && Number.isFinite(Date.parse(award.updated_at))
        ? award.updated_at
        : award.created_at;
    if (!dates.has(award.achievement_id) && Number.isFinite(Date.parse(date))) {
      dates.set(award.achievement_id, date);
    }
  }
  const definitions = new Map(achievements?.map((achievement) => [achievement.id, achievement]));
  for (const award of awards ?? []) {
    if (award.achievement && !definitions.has(award.achievement_id))
      definitions.set(award.achievement_id, award.achievement);
  }
  return [...definitions.values()]
    .map((achievement) => ({
      achievement,
      earnedAt: dates.get(achievement.id) ?? achievement.earned_at ?? undefined,
    }))
    .sort((a, b) => {
      const dateA = a.earnedAt ? Date.parse(a.earnedAt) : 0;
      const dateB = b.earnedAt ? Date.parse(b.earnedAt) : 0;
      return dateB - dateA || a.achievement.name.localeCompare(b.achievement.name);
    });
}

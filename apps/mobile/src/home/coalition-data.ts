export type Coalition = {
  id: number;
  name: string;
  color: string | null;
  image_url?: string | null;
  bloc_id?: number;
};

export type CoalitionPerson = { login: string; name: string; photo: string | null; score: string };
export type CoalitionDetails = {
  name: string;
  color: string;
  cover: string | null;
  emblem: string | null;
  score: string;
  master: CoalitionPerson | null;
  weekly: CoalitionPerson[];
  tournament: CoalitionPerson[];
  scores: {
    id: string;
    user: CoalitionPerson;
    date: string;
    reason: string;
    score: string;
    positive: boolean;
  }[];
  links: { label: string; path: string }[];
};
export type CoalitionSummary = Pick<
  CoalitionDetails,
  "name" | "color" | "cover" | "emblem" | "score" | "master"
> & {
  slug: string;
  topScorer: CoalitionPerson | null;
  bonus: string;
  manualPoints: string;
};

export type CoalitionScoreHistory = {
  name: string;
  color: string;
  data: [number, number][];
};
export type CoalitionScores = {
  name: string;
  color: string;
  period: string;
  scores: CoalitionDetails["scores"];
  hasMore: boolean;
  pagination: { from: number; to: number; total: number } | null;
};

export const noteSections = ["general", "ideas", "tasks", "meetings"] as const;
export type NoteSection = typeof noteSections[number];

export const noteSectionLabels: Record<NoteSection, string> = {
  general: "Genel",
  ideas: "Fikirler",
  tasks: "Yapılacaklar",
  meetings: "Toplantılar",
};

export const noteTitleLimit = 120;
export const noteContentLimit = 10_000;

export type NoteFields = { section: NoteSection; title: string; content: string; team_id: string | null };
export type PersonalNote = NoteFields & { id: string; owner_id: string; updated_at: string; version: number };

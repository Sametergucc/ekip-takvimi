export type Team = {
  id: string;
  name: string;
  created_at: string;
  role: "admin" | "member";
  share_availability: boolean;
};

export type Member = {
  user_id: string;
  email: string;
  role: Team["role"];
  first_name: string | null;
  last_name: string | null;
};

export type Profile = {
  user_id: string;
  email: string;
  time_zone: string;
  first_name: string | null;
  last_name: string | null;
  needs_password: boolean;
};
export type View = "all" | "personal" | "team";

export type EventFields = {
  title: string;
  description: string | null;
  location: string | null;
} & (
  | { all_day: true; start_date: string; end_date: string; starts_at: null; ends_at: null; planning_minutes?: null }
  | { all_day: false; start_date: null; end_date: null; starts_at: string; ends_at: string; planning_minutes?: null }
  | { all_day: false; start_date: null; end_date: null; starts_at: null; ends_at: null; planning_minutes: number }
);

export type CalendarEvent = EventFields & {
  id: string;
  owner_id: string | null;
  team_id: string | null;
  team_name?: string | null;
  created_by: string | null;
  updated_by: string | null;
  created_at: string;
  updated_at: string;
  version: number;
  is_task: boolean;
  completed_at: string | null;
};

export type Slot = { starts_at: string; ends_at: string; available: number };
export type Availability = { total: number; checked: number; slots: Slot[] };

export type TeamCode = { code: string };

export type HackathonFields = {
  title: string;
  application_deadline: string;
  submission_deadline: string;
  note: string | null;
  application_url: string | null;
};

export type Hackathon = HackathonFields & {
  id: string;
  team_id: string;
  version: number;
};

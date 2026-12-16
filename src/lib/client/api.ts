import type { Availability, CalendarEvent, EventFields, Hackathon, HackathonFields, Member, Profile, Team, TeamCode, View } from "@/lib/contracts";
import type { NoteFields, PersonalNote } from "@/lib/personal-notes";

export class RequestFailure extends Error {
  constructor(readonly status: number, readonly code: string, message: string) {
    super(message);
  }
}

async function request<T>(path: string, options: RequestInit = {}): Promise<T> {
  const response = await fetch("/api" + path, {
    ...options,
    cache: "no-store",
    headers: options.body ? { "Content-Type": "application/json" } : undefined,
  });
  if (response.status === 204) return undefined as T;

  const payload = await response.json().catch(() => null);
  if (!response.ok || payload === null) {
    throw new RequestFailure(response.status, payload?.error?.code ?? "server_error",
      payload?.error?.fields?.[0]?.message ?? payload?.error?.message ?? "İşlem şu anda tamamlanamadı.");
  }
  return payload.data as T;
}

const send = <T>(path: string, method: string, value: unknown) =>
  request<T>(path, { method, body: JSON.stringify(value) });

const hackathonPath = (teamId: string) => "/teams/" + teamId + "/hackathons";

export const client = {
  profile: () => request<Profile>("/me"),
  updateProfile: (first_name: string, last_name: string) => send<Profile>("/me", "PATCH", { first_name, last_name }),
  setTimeZone: (time_zone: string) => send<Profile>("/me", "PATCH", { time_zone }),
  setPassword: (password: string) => send<void>("/me", "PUT", { password }),
  signIn: (email: string, password: string) => send("/auth/sign-in", "POST", { email, password }),
  signUp: (first_name: string, last_name: string, email: string) =>
    send("/auth/sign-up", "POST", { first_name, last_name, email }),
  signOut: () => request<void>("/auth/sign-out", { method: "POST" }),
  teams: () => request<Team[]>("/teams"),
  createTeam: (name: string) => send<Team & TeamCode>("/teams", "POST", { name }),
  members: (id: string, signal?: AbortSignal) => request<Member[]>("/teams/" + id + "/members", { signal }),
  rotateCode: (id: string) => request<TeamCode>("/teams/" + id + "/code", { method: "POST" }),
  shareAvailability: (id: string, share: boolean) => send<boolean>("/teams/" + id + "/availability", "PATCH", { share }),
  joinTeam: (code: string) => send<{ team_id: string }>("/teams/join", "POST", { code }),
  removeMember: (id: string, user: string) => request<void>("/teams/" + id + "/members/" + user, { method: "DELETE" }),
  hackathons: (teamId: string, signal?: AbortSignal) => request<Hackathon[]>(hackathonPath(teamId), { signal }),
  createHackathon: (teamId: string, fields: HackathonFields) => send<Hackathon>(hackathonPath(teamId), "POST", fields),
  updateHackathon: (teamId: string, id: string, fields: HackathonFields & { version: number }) =>
    send<Hackathon>(hackathonPath(teamId) + "/" + id, "PUT", fields),
  deleteHackathon: (teamId: string, id: string, version: number) =>
    send<void>(hackathonPath(teamId) + "/" + id, "DELETE", { version }),
  personalNotes: (teamId: string | null, signal?: AbortSignal) => request<PersonalNote[]>(
    teamId ? "/personal-notes?" + new URLSearchParams({ team_id: teamId }) : "/personal-notes", { signal },
  ),
  createNote: (id: string, fields: NoteFields) => send<PersonalNote>("/personal-notes", "POST", { id, ...fields }),
  updateNote: (id: string, version: number, fields: NoteFields) => send<PersonalNote>("/personal-notes/" + id, "PUT", { version, ...fields }),
  deleteNote: (id: string, version: number) => send<void>("/personal-notes/" + id, "DELETE", { version }),
  events: (params: { from: string; to: string; view: View; team_id?: string; time_zone: string }, signal?: AbortSignal) => {
    const query = new URLSearchParams({ from: params.from, to: params.to, view: params.view, time_zone: params.time_zone });
    if (params.team_id) query.set("team_id", params.team_id);
    return request<CalendarEvent[]>("/events?" + query, { signal });
  },
  event: (id: string) => request<CalendarEvent>("/events/" + id),
  queue: (signal?: AbortSignal) => request<CalendarEvent[]>("/events/queue", { signal }),
  availability: (id: string, from: string, time_zone: string, signal?: AbortSignal) => {
    const query = new URLSearchParams({ from, time_zone });
    return request<Availability>("/events/" + id + "/availability?" + query, { signal });
  },
  createEvent: (event: EventFields & { team_id: string | null; is_task?: boolean }) => send<CalendarEvent>("/events", "POST", event),
  updateEvent: (id: string, event: EventFields & { version: number }) => send<CalendarEvent>("/events/" + id, "PUT", event),
  completeTask: (id: string, version: number, completed: boolean) => send<CalendarEvent>("/events/" + id, "PATCH", { version, completed }),
  deleteEvent: (id: string, version: number) => send<void>("/events/" + id, "DELETE", { version }),
};

export function errorText(error: unknown) {
  return error instanceof RequestFailure ? error.message : "İşlem şu anda tamamlanamadı. Bağlantını kontrol et.";
}

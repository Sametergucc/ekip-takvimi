"use client";

import { useCallback, useEffect, useState } from "react";
import { Avatar } from "@astryxdesign/core/Avatar";
import { CalendarDays, Layers, LogOut, NotebookPen, Search, UserRound, UsersRound } from "lucide-react";
import type { Profile, Team, View } from "@/lib/contracts";
import { client, errorText, RequestFailure } from "@/lib/client/api";
import { AuthScreen, Brand } from "./auth-screen";
import { Calendar } from "./calendar";
import { calendarColor } from "./calendar-grid";
import { ProfilePanel } from "./profile-panel";
import { TeamSettings } from "./team-settings";

type Panel = "takvimim" | "ekibim" | "notlarim" | "profilim";

const navigation = [
  { id: "takvimim", label: "Takvimim", Icon: CalendarDays },
  { id: "ekibim", label: "Ekibim", Icon: UsersRound },
  { id: "notlarim", label: "Notlarım", Icon: NotebookPen },
] as const;

const scopes = [
  { id: "personal", label: "Kişisel", Icon: UserRound, color: "violet" },
  { id: "all", label: "Tümü", Icon: Layers, color: "" },
  { id: "team", label: "Ekip", Icon: UsersRound, color: "teal" },
] as const;

export function Workspace() {
  const [profile, setProfile] = useState<Profile | null | undefined>(undefined);
  const [teams, setTeams] = useState<Team[]>([]);
  const [panel, setPanel] = useState<Panel>("takvimim");
  const [scope, setScope] = useState<{ view: View; teamId?: string }>({ view: "personal" });
  const [search, setSearch] = useState("");
  const [error, setError] = useState("");

  const refreshTeams = useCallback(async () => {
    setTeams(await client.teams());
  }, []);

  const refreshProfile = useCallback(async () => {
    setError("");
    try {
      setProfile(await client.profile());
      void refreshTeams().catch((failure) => setError(errorText(failure)));
    } catch (failure) {
      setProfile(null);
      if (!(failure instanceof RequestFailure && failure.status === 401)) setError(errorText(failure));
    }
  }, [refreshTeams]);

  useEffect(() => {
    function restoreView() {
      const view = new URLSearchParams(window.location.search).get("gorunum");
      setPanel(view === "ekibim" || view === "profilim" || view === "notlarim" ? view : "takvimim");
    }
    restoreView();
    window.addEventListener("popstate", restoreView);
    void refreshProfile();
    return () => window.removeEventListener("popstate", restoreView);
  }, [refreshProfile]);

  function goTo(next: Panel, replace = false) {
    setPanel(next);
    const url = new URL(window.location.href);
    if (next === "takvimim") url.searchParams.delete("gorunum");
    else url.searchParams.set("gorunum", next);
    if (url.href !== window.location.href) {
      if (replace) history.replaceState(null, "", url);
      else history.pushState(null, "", url);
    }
  }

  async function signOut() {
    if (profile?.needs_password && !window.confirm("Hesabına tekrar giriş yapabilmek için çıkmadan önce Profilim ekranında parola belirle. Yine de çıkış yapılsın mı?")) return;
    try {
      await client.signOut();
      setError("");
      setProfile(null);
      setTeams([]);
      setScope({ view: "personal" });
      setSearch("");
      goTo("takvimim", true);
    } catch (failure) {
      setError(errorText(failure));
    }
  }

  function selectCalendar(view: View, teamId?: string) {
    setScope({ view, teamId });
    goTo("takvimim");
  }

  if (profile === undefined) return <section className="initial-state"><Brand /><p role="status">Takvimin açılıyor…</p></section>;

  if (!profile) return <>
    {error && <p className="session-error error" role="alert">{error}</p>}
    <AuthScreen onAuthenticated={async () => { goTo("takvimim", true); await refreshProfile(); }} />
  </>;

  const name = [profile.first_name, profile.last_name].filter(Boolean).join(" ") || profile.email;
  const teamId = teams.some((team) => team.id === scope.teamId) ? scope.teamId : undefined;

  return <section className="workspace" aria-label="Ekip Takvimi çalışma alanı">
    <aside className="workspace-sidebar" aria-label="Takvim menüsü">
      <header className="sidebar-brand"><Brand /></header>
      <nav className="sidebar-actions" aria-label="Çalışma alanı">
        <h2 className="sidebar-label">Çalışma alanı</h2>
        {navigation.map(({ id, label, Icon }) => <button type="button" key={id}
          aria-current={panel === id ? "page" : undefined} onClick={() => goTo(id)}>
          <Icon aria-hidden="true" size={17} />{label}
        </button>)}
      </nav>
      <section className="sidebar-actions sidebar-calendars" aria-labelledby="sidebar-calendar-label">
        <h2 className="sidebar-label" id="sidebar-calendar-label">Takvimler</h2>
        {scopes.map(({ id, label, Icon, color }) => <button type="button" key={id} data-calendar-color={color}
          aria-pressed={panel === "takvimim" && scope.view === id && !teamId} onClick={() => selectCalendar(id)}>
          <Icon aria-hidden="true" size={16} />{label}
        </button>)}
        {teams.map((team) => <button type="button" key={team.id} data-calendar-color={calendarColor(team.id)}
          aria-pressed={panel === "takvimim" && teamId === team.id} onClick={() => selectCalendar("team", team.id)}>
          <CalendarDays aria-hidden="true" size={16} />{team.name}
        </button>)}
      </section>
      <button type="button" className="sidebar-logout" aria-label="Çıkış yap" onClick={signOut}>
        <LogOut aria-hidden="true" size={17} />Çıkış yap
      </button>
    </aside>
    <header className="workspace-topbar">
      {panel === "takvimim" ? <label className="calendar-search">
        <Search aria-hidden="true" size={17} />
        <input type="search" aria-label="Görünümde etkinlik ara" placeholder="Etkinlik ara…" value={search} onChange={(event) => setSearch(event.target.value)} />
      </label> : <p className="topbar-context">{panel === "ekibim" ? "Ekip yönetimi" : panel === "notlarim" ? "Kişisel notlar" : "Hesap"}</p>}
      <button type="button" className="account-button" aria-label="Profilim" aria-current={panel === "profilim" ? "page" : undefined} onClick={() => goTo("profilim")}>
        <Avatar name={name} size="sm" tooltip={false} />{name}
      </button>
    </header>
    <section className="app-content" data-panel={panel}>
      {error && <p className="workspace-message error" role="alert">{error}</p>}
      {panel === "ekibim" ? <TeamSettings teams={teams} onChanged={refreshTeams} /> :
        panel === "profilim" ? <ProfilePanel profile={profile} onSave={setProfile} /> :
          <Calendar key={panel + profile.time_zone} teams={teams} timeZone={profile.time_zone}
            view={scope.view} teamId={teamId} search={search} notes={panel === "notlarim"} />}
    </section>
  </section>;
}

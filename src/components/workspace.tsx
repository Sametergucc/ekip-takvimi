"use client";

import { useCallback, useEffect, useRef, useState } from "react";
import { Avatar } from "@astryxdesign/core/Avatar";
import { Temporal } from "@js-temporal/polyfill";
import { CalendarDays, Layers, LogOut, NotebookPen, Search, UserRound, UsersRound, X } from "lucide-react";
import type { Profile, Team, View } from "@/lib/contracts";
import { dateOf, todayIn } from "@/lib/dates";
import { client, errorText, RequestFailure } from "@/lib/client/api";
import { AuthScreen, Brand } from "./auth-screen";
import { Calendar } from "./calendar";
import { calendarColor } from "./calendar-grid";
import { PersonalNotes } from "./personal-notes";
import { ProfilePanel } from "./profile-panel";
import { TeamSettings } from "./team-settings";
import { CommandSearch } from "./ui/command-search";
import { MiniCalendar } from "./ui/mini-calendar";

type Panel = "takvimim" | "ekibim" | "hackathonlar" | "notlarim" | "profilim";

const navigation = [
  { id: "takvimim", label: "Takvimim", Icon: CalendarDays },
  { id: "ekibim", label: "Ekibim", Icon: UsersRound },
  { id: "notlarim", label: "Notlarım", Icon: NotebookPen },
] as const;

const mobileNavigation = [...navigation, { id: "profilim", label: "Profilim", Icon: UserRound }] as const;

const scopes = [
  { id: "personal", label: "Kişisel", Icon: UserRound, color: "violet" },
  { id: "all", label: "Tümü", Icon: Layers, color: "" },
  { id: "team", label: "Ekip", Icon: UsersRound, color: "teal" },
] as const;

export function Workspace() {
  const [profile, setProfile] = useState<Profile | null | undefined>(undefined);
  const [teams, setTeams] = useState<Team[]>([]);
  const [panel, setPanel] = useState<Panel>("takvimim");
  const [scope, setScope] = useState<{ view: View; teamId?: string }>({ view: "all" });
  const [focusDate, setFocusDate] = useState<string | null>(null);
  const [search, setSearch] = useState("");
  const [mobileSearch, setMobileSearch] = useState(false);
  const [error, setError] = useState("");
  const searchInput = useRef<HTMLInputElement>(null);
  const searchTrigger = useRef<HTMLButtonElement>(null);
  const content = useRef<HTMLElement>(null);
  const searchVisible = mobileSearch || search.length > 0;
  const rememberDate = useCallback((date: Temporal.PlainDate) => setFocusDate(date.toString()), []);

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
      const query = new URLSearchParams(window.location.search);
      const view = query.get("gorunum");
      if (view === "ekibim" && query.get("bolum") === "hackathonlar") setPanel("hackathonlar");
      else setPanel(view === "ekibim" || view === "profilim" || view === "notlarim" ? view : "takvimim");
    }
    restoreView();
    window.addEventListener("popstate", restoreView);
    void refreshProfile();
    return () => window.removeEventListener("popstate", restoreView);
  }, [refreshProfile]);

  useEffect(() => {
    if (mobileSearch && panel === "takvimim") searchInput.current?.focus();
  }, [mobileSearch, panel]);

  function goTo(next: Panel, replace = false) {
    if (panel !== next) {
      setMobileSearch(false);
      content.current?.scrollTo({ top: 0 });
      window.scrollTo({ top: 0 });
    }
    setPanel(next);
    const url = new URL(window.location.href);
    if (next === "takvimim") url.searchParams.delete("gorunum");
    else url.searchParams.set("gorunum", next === "hackathonlar" ? "ekibim" : next);
    if (next === "hackathonlar") url.searchParams.set("bolum", "hackathonlar");
    else url.searchParams.delete("bolum");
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
      setScope({ view: "all" });
      setFocusDate(null);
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

  function jumpToDate(date: Temporal.PlainDate) {
    setFocusDate(date.toString());
    goTo("takvimim");
  }

  function hideSearch() {
    setSearch("");
    setMobileSearch(false);
    searchTrigger.current?.focus();
  }

  if (profile === undefined) {
    return (
      <section className="initial-state">
        <Brand />
        <p role="status">Takvimin açılıyor…</p>
      </section>
    );
  }

  if (!profile) {
    return (
      <>
        {error && <p className="session-error error" role="alert">{error}</p>}
        <AuthScreen onAuthenticated={async () => { goTo("takvimim", true); await refreshProfile(); }} />
      </>
    );
  }

  const name = [profile.first_name, profile.last_name].filter(Boolean).join(" ") || profile.email;
  const teamId = teams.some((team) => team.id === scope.teamId) ? scope.teamId : undefined;
  const teamPanel = panel === "ekibim" || panel === "hackathonlar";
  const today = todayIn(profile.time_zone);
  const miniSelected = focusDate ? dateOf(focusDate) : today;

  return (
    <section className="workspace" aria-label="Ekip Takvimi çalışma alanı">
      <aside className="workspace-sidebar" aria-label="Takvim menüsü">
        <header className="sidebar-brand">
          <Brand />
        </header>

        <nav className="sidebar-actions" aria-label="Çalışma alanı">
          <h2 className="sidebar-label">Çalışma alanı</h2>
          {navigation.map(({ id, label, Icon }) => (
            <button
              type="button"
              key={id}
              aria-current={panel === id || (id === "ekibim" && teamPanel) ? "page" : undefined}
              onClick={() => goTo(id)}
            >
              <Icon aria-hidden="true" size={16} />
              <span>{label}</span>
            </button>
          ))}
        </nav>

        {panel !== "notlarim" && <MiniCalendar today={today} selectedDate={miniSelected} onSelectDate={jumpToDate} />}

        <section className="sidebar-actions sidebar-calendars" aria-labelledby="sidebar-calendar-label">
          <h2 className="sidebar-label" id="sidebar-calendar-label">Takvimler</h2>
          {scopes.map(({ id, label, Icon, color }) => (
            <button
              type="button"
              key={id}
              data-calendar-color={color || undefined}
              aria-pressed={panel === "takvimim" && scope.view === id && !teamId}
              onClick={() => selectCalendar(id)}
            >
              {color ? <span className="calendar-dot" aria-hidden="true" /> : <Icon aria-hidden="true" size={15} />}
              <span>{label}</span>
            </button>
          ))}
          {teams.map((team) => (
            <button
              type="button"
              key={team.id}
              data-calendar-color={calendarColor(team.id)}
              aria-pressed={panel === "takvimim" && teamId === team.id}
              onClick={() => selectCalendar("team", team.id)}
            >
              <span className="calendar-dot" aria-hidden="true" />
              <span>{team.name}</span>
            </button>
          ))}
        </section>

        <footer className="sidebar-footer">
          <button type="button" className="sidebar-logout" aria-label="Çıkış yap" onClick={signOut}>
            <LogOut aria-hidden="true" size={16} />
            <span>Çıkış yap</span>
          </button>
        </footer>
      </aside>

      <header className="workspace-topbar">
        <section className="mobile-brand"><Brand /></section>
        {panel === "takvimim" ? (
          <CommandSearch
            inputRef={searchInput}
            value={search}
            mobileOpen={searchVisible}
            onChange={setSearch}
            onClose={hideSearch}
          />
        ) : (
          <p className="topbar-context">
            {teamPanel ? "Ekip yönetimi & müsaitlik" : panel === "notlarim" ? "Notlar" : "Hesap & tercihler"}
          </p>
        )}

        {panel === "takvimim" ? (
          <button
            type="button"
            ref={searchTrigger}
            className="mobile-top-action icon-button"
            aria-label={searchVisible ? "Aramayı kapat" : "Etkinlik ara"}
            aria-expanded={searchVisible}
            aria-controls="calendar-search"
            onClick={() => { if (searchVisible) hideSearch(); else setMobileSearch(true); }}
          >
            {searchVisible ? <X size={19} aria-hidden="true" /> : <Search size={19} aria-hidden="true" />}
          </button>
        ) : null}

        {panel === "profilim" ? (
          <button type="button" className="mobile-top-action mobile-logout" aria-label="Çıkış yap" onClick={signOut}>
            <LogOut size={17} aria-hidden="true" />
            <span>Çıkış yap</span>
          </button>
        ) : null}

        <button
          type="button"
          className="account-button"
          aria-label="Profilim"
          aria-current={panel === "profilim" ? "page" : undefined}
          onClick={() => goTo("profilim")}
        >
          <Avatar name={name} size="sm" tooltip={false} />
          <span className="account-name">{name}</span>
        </button>
      </header>

      <section className="app-content" data-panel={panel} ref={content}>
        {error && <p className="workspace-message error" role="alert">{error}</p>}
        {teamPanel ? (
          <TeamSettings teams={teams} onChanged={refreshTeams} showHackathons={panel === "hackathonlar"}
            onSectionChange={(show) => goTo(show ? "hackathonlar" : "ekibim")} />
        ) : panel === "profilim" ? (
          <ProfilePanel profile={profile} onSave={setProfile} />
        ) : panel === "notlarim" ? (
          <PersonalNotes key={profile.user_id} timeZone={profile.time_zone} userId={profile.user_id} teams={teams} preferredTeamId={teamId} />
        ) : (
          <Calendar
            key={profile.time_zone}
            teams={teams}
            timeZone={profile.time_zone}
            view={scope.view}
            teamId={teamId}
            search={search}
            externalDate={focusDate}
            onDateChange={rememberDate}
            onSearch={setSearch}
            mobileNavigation={(close) => <nav className="phone-sheet-navigation" aria-label="Mobil gezinme">
              {mobileNavigation.map(({ id, label, Icon }) => <button key={id} type="button"
                aria-current={panel === id ? "page" : undefined} onClick={() => { close(); goTo(id); }}>
                <Icon size={18} aria-hidden="true" />{label}
              </button>)}
            </nav>}
            scopeControl={
              <span className="select-shell calendar-mobile-scope-shell">
                <select
                  className="calendar-mobile-scope"
                  aria-label="Takvim filtresi"
                  value={teamId ?? scope.view}
                  onChange={(event) => {
                    const value = event.target.value;
                    if (value === "personal" || value === "all" || value === "team") selectCalendar(value);
                    else selectCalendar("team", value);
                  }}
                >
                  {scopes.map(({ id, label }) => <option key={id} value={id}>{label}</option>)}
                  {teams.map((team) => <option key={team.id} value={team.id}>{team.name}</option>)}
                </select>
              </span>
            }
            onReveal={(filters) => {
              if (filters.scope) setScope({ view: "all" });
              if (filters.search) setSearch("");
            }}
          />
        )}
      </section>

      <nav className="mobile-nav" aria-label="Mobil gezinme">
        {mobileNavigation.map(({ id, label, Icon }) => (
          <button
            type="button"
            key={id}
            aria-current={panel === id || (id === "ekibim" && teamPanel) ? "page" : undefined}
            onClick={() => goTo(id)}
          >
            <Icon size={19} aria-hidden="true" />
            <span>{label}</span>
          </button>
        ))}
      </nav>
    </section>
  );
}

"use client";

import { useState, type FormEvent } from "react";
import { Avatar } from "@astryxdesign/core/Avatar";
import { Badge } from "@astryxdesign/core/Badge";
import { Globe2, KeyRound, UserRound } from "lucide-react";
import type { Profile } from "@/lib/contracts";
import { client, errorText } from "@/lib/client/api";

const COMMON_ZONES = [
  "Europe/Istanbul",
  "Europe/London",
  "Europe/Berlin",
  "Europe/Paris",
  "America/New_York",
  "America/Los_Angeles",
  "Asia/Tokyo",
  "UTC",
] as const;

export function ProfilePanel({ profile, onSave }: { profile: Profile; onSave: (profile: Profile) => void }) {
  const [info, setInfo] = useState("");
  const [error, setError] = useState("");
  const [busy, setBusy] = useState(false);

  async function save(event: FormEvent<HTMLFormElement>, action: (values: FormData) => Promise<Profile>, message: string) {
    event.preventDefault();
    const form = event.currentTarget;
    const values = new FormData(form);
    setBusy(true);
    setInfo("");
    setError("");
    try {
      onSave(await action(values));
      setInfo(message);
      if (values.has("password")) form.reset();
    } catch (failure) {
      setError(errorText(failure));
    } finally {
      setBusy(false);
    }
  }

  const fullName = [profile.first_name, profile.last_name].filter(Boolean).join(" ") || profile.email;

  return (
    <section className="workspace-section settings-grid">
      <header className="section-title profile-hero">
        <span className="profile-hero-identity">
          <Avatar name={fullName} size="lg" tooltip={false} />
          <div>
            <h1>Profilim</h1>
            <p className="muted">{profile.email}</p>
          </div>
        </span>
        <Badge variant="neutral" label={profile.time_zone} />
      </header>

      <form
        className="panel stack"
        onSubmit={(event) => save(event, (values) =>
          client.updateProfile(String(values.get("first_name")), String(values.get("last_name"))), "Profil kaydedildi")}
      >
        <header className="card-heading">
          <span className="card-icon"><UserRound size={16} aria-hidden="true" /></span>
          <div>
            <h2>Kişisel bilgiler</h2>
            <p className="muted">Ekip listelerinde görünecek adın ve soyadın.</p>
          </div>
        </header>
        <div className="name-grid">
          <label>
            Ad
            <input name="first_name" defaultValue={profile.first_name ?? ""} autoComplete="given-name" maxLength={60} required />
          </label>
          <label>
            Soyad
            <input name="last_name" defaultValue={profile.last_name ?? ""} autoComplete="family-name" maxLength={60} required />
          </label>
        </div>
        <label>
          E-posta
          <input type="email" readOnly value={profile.email} />
        </label>
        <div>
          <button className="primary" disabled={busy}>Profili kaydet</button>
        </div>
      </form>

      <section className="stack">
        <form
          className="panel stack"
          onSubmit={(event) => save(event, (values) =>
            client.setTimeZone(String(values.get("zone"))), "Saat dilimi kaydedildi")}
        >
          <header className="card-heading">
            <span className="card-icon"><Globe2 size={16} aria-hidden="true" /></span>
            <div>
              <h2>Takvim ayarları</h2>
              <p className="muted">Saatli etkinlikler ve ortak saat önerileri bu dilime göre gösterilir.</p>
            </div>
          </header>
          <label>
            Saat dilimi
            <input key={profile.time_zone} name="zone" list="common-timezones" defaultValue={profile.time_zone} required />
          </label>
          <datalist id="common-timezones">
            {COMMON_ZONES.map((zone) => <option key={zone} value={zone} />)}
          </datalist>
          <div>
            <button disabled={busy}>Saat dilimini kaydet</button>
          </div>
        </form>

        <form
          className="panel stack"
          onSubmit={(event) => save(event, async (values) => {
            await client.setPassword(String(values.get("password")));
            return { ...profile, needs_password: false };
          }, "Parola kaydedildi")}
        >
          <header className="card-heading">
            <span className="card-icon"><KeyRound size={16} aria-hidden="true" /></span>
            <div>
              <h2>Giriş parolası</h2>
              <p className="muted">Çıkış yaptıktan sonra veya başka bir cihazda giriş yapmak için parola belirle.</p>
            </div>
          </header>
          <label>
            Yeni parola
            <input type="password" name="password" placeholder="En az 8 karakter" autoComplete="new-password" minLength={8} maxLength={72} required />
          </label>
          <div>
            <button disabled={busy}>Parolayı kaydet</button>
          </div>
        </form>
      </section>

      {info && <p className="workspace-message success" role="status">{info}</p>}
      {error && <p className="workspace-message error" role="alert">{error}</p>}
    </section>
  );
}

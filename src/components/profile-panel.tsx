"use client";

import { useState, type FormEvent } from "react";
import type { Profile } from "@/lib/contracts";
import { client, errorText } from "@/lib/client/api";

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

  return <section className="workspace-section settings-grid">
    <header className="section-title"><h1>Profilim</h1></header>
    <form className="panel stack" onSubmit={(event) => save(event, (values) =>
      client.updateProfile(String(values.get("first_name")), String(values.get("last_name"))), "Profil kaydedildi")}>
      <h2>Kişisel bilgiler</h2>
      <div className="name-grid">
        <label>Ad<input name="first_name" defaultValue={profile.first_name ?? ""} autoComplete="given-name" maxLength={60} required /></label>
        <label>Soyad<input name="last_name" defaultValue={profile.last_name ?? ""} autoComplete="family-name" maxLength={60} required /></label>
      </div>
      <label>E-posta<input type="email" readOnly value={profile.email} /></label>
      <div><button className="primary" disabled={busy}>Profili kaydet</button></div>
    </form>
    <section className="stack">
      <form className="panel stack" onSubmit={(event) => save(event, (values) =>
        client.setTimeZone(String(values.get("zone"))), "Saat dilimi kaydedildi")}>
        <h2>Takvim ayarları</h2>
        <label>Saat dilimi<input key={profile.time_zone} name="zone" defaultValue={profile.time_zone} required /></label>
        <div><button disabled={busy}>Saat dilimini kaydet</button></div>
      </form>
      <form className="panel stack" onSubmit={(event) => save(event, async (values) => {
        await client.setPassword(String(values.get("password")));
        return { ...profile, needs_password: false };
      }, "Parola kaydedildi")}>
        <h2>Giriş parolası</h2>
        <p className="muted">Çıkış yaptıktan sonra veya başka bir cihazda giriş yapmak için parola belirle.</p>
        <label>Yeni parola<input type="password" name="password" autoComplete="new-password" minLength={8} maxLength={72} required /></label>
        <div><button disabled={busy}>Parolayı kaydet</button></div>
      </form>
    </section>
    {info && <p className="workspace-message" role="status">{info}</p>}
    {error && <p className="workspace-message error" role="alert">{error}</p>}
  </section>;
}

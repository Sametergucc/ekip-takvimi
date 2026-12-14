"use client";

import { useState, type FormEvent } from "react";
import { Button } from "@astryxdesign/core/Button";
import { ArrowRight, CalendarDays } from "lucide-react";
import { client, errorText } from "@/lib/client/api";

export function Brand() {
  return <span className="brand"><span className="brand-icon"><CalendarDays aria-hidden="true" /></span>Ekip Takvimi</span>;
}

export function AuthScreen({ onAuthenticated }: { onAuthenticated: () => Promise<void> }) {
  const [signingUp, setSigningUp] = useState(true);
  const [busy, setBusy] = useState(false);
  const [error, setError] = useState("");

  async function submit(event: FormEvent<HTMLFormElement>) {
    event.preventDefault();
    const form = new FormData(event.currentTarget);
    const email = String(form.get("email")).trim();
    setBusy(true);
    setError("");
    try {
      if (signingUp) await client.signUp(String(form.get("first_name")), String(form.get("last_name")), email);
      else await client.signIn(email, String(form.get("password")));
      await onAuthenticated();
    } catch (failure) {
      setError(errorText(failure));
    } finally {
      setBusy(false);
    }
  }

  return <div className="auth-shell">
    <section className="auth-main" aria-labelledby="auth-title">
      <header><Brand /></header>
      <section className="auth-content">
        <h1 id="auth-title">{signingUp ? "Profilini oluştur" : "Takvimine giriş yap"}</h1>
        <p className="muted">{signingUp ? "Kişisel planlarını ve ekip etkinliklerini aynı yerde gör." : "E-posta adresin ve parolanla devam et."}</p>
        <form className="auth-form" onSubmit={submit}>
          {signingUp && <div className="name-grid">
            <label>Ad<input name="first_name" autoComplete="given-name" maxLength={60} required /></label>
            <label>Soyad<input name="last_name" autoComplete="family-name" maxLength={60} required /></label>
          </div>}
          <label>E-posta<input name="email" type="email" autoComplete="email" maxLength={254} required /></label>
          {!signingUp && <label>Parola<input name="password" type="password" autoComplete="current-password" required /></label>}
          {error && <p className="error" role="alert">{error}</p>}
          <Button className="auth-submit" type="submit" variant="primary" size="lg" width="100%"
            label={signingUp ? "Hesap oluştur" : "Giriş yap"} isLoading={busy}
            endContent={<ArrowRight aria-hidden="true" size={17} />} />
        </form>
        <p className="auth-switch">
          {signingUp ? "Zaten hesabın var mı?" : "İlk kez mi kullanıyorsun?"}{" "}
          <button className="text-button" type="button" onClick={() => {
            setSigningUp(!signingUp);
            setError("");
          }} disabled={busy}>
            {signingUp ? "Giriş yap" : "Profil oluştur"}
          </button>
        </p>
      </section>
    </section>
    <CalendarPreview />
  </div>;
}

const previews: Record<number, { title: string; className: string }> = {
  7: { title: "Ekip planı", className: "preview-team" },
  8: { title: "Odak", className: "preview-personal" },
  13: { title: "Tasarım", className: "preview-team" },
  16: { title: "Planlama", className: "preview-personal" },
  22: { title: "Sunum", className: "preview-team" },
};

function CalendarPreview() {
  return <figure className="auth-preview" aria-label="Takvim örneği">
    <figcaption>
      <h2>Ayını bir bakışta gör</h2>
    </figcaption>
    <section className="preview-sheet" aria-hidden="true">
      <header className="preview-top"><strong>Ekim 2026</strong><CalendarDays size={19} /></header>
      <ol className="preview-grid">
        {["Pzt", "Sal", "Çar", "Per", "Cum", "Cmt", "Paz"].map((day) => <li className="preview-weekday" key={day}>{day}</li>)}
        {Array.from({ length: 35 }, (_, index) => {
          const day = index - 2;
          const preview = previews[day];
          return <li key={index} className={day === 13 ? "preview-day preview-active" : "preview-day"}>
            {day > 0 && day <= 31 && <>
              <time>{day}</time>
              {preview && <small className={preview.className}>{preview.title}</small>}
            </>}
          </li>;
        })}
      </ol>
    </section>
  </figure>;
}

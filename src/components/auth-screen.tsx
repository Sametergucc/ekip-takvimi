"use client";

import { useState, type FormEvent } from "react";
import { Button } from "@astryxdesign/core/Button";
import { ArrowRight, CalendarDays, CheckCircle2, Clock, Sparkles, UsersRound } from "lucide-react";
import { client, errorText } from "@/lib/client/api";

export function Brand() {
  return (
    <span className="brand">
      <span className="brand-icon">
        <CalendarDays aria-hidden="true" />
      </span>
      <span className="brand-wordmark">Ekip Takvimi</span>
    </span>
  );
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

  return (
    <div className="auth-shell">
      <section className="auth-main" aria-labelledby="auth-title">
        <header className="auth-header">
          <Brand />
        </header>

        <section className="auth-content">
          <p className="auth-kicker">
            <Sparkles size={13} aria-hidden="true" />
            <span>Kişisel &amp; Ekip Planlama</span>
          </p>
          <h1 id="auth-title">{signingUp ? "Profilini oluştur" : "Takvimine giriş yap"}</h1>
          <p className="muted auth-lead">
            {signingUp
              ? "Kişisel planlarını, yapılacaklarını ve ekip etkinliklerini sakin bir çalışma alanında yönet."
              : "E-posta adresin ve parolanla takvimine kaldığın yerden devam et."}
          </p>

          <form className="auth-form" onSubmit={submit}>
            {signingUp && (
              <div className="name-grid">
                <label>
                  Ad
                  <input name="first_name" placeholder="Deniz" autoComplete="given-name" maxLength={60} required />
                </label>
                <label>
                  Soyad
                  <input name="last_name" placeholder="Işık" autoComplete="family-name" maxLength={60} required />
                </label>
              </div>
            )}
            <label>
              E-posta
              <input name="email" type="email" placeholder="ornek@alanadi.com" autoComplete="email" maxLength={254} required />
            </label>
            {!signingUp && (
              <label>
                Parola
                <input name="password" type="password" placeholder="••••••••" autoComplete="current-password" required />
              </label>
            )}
            {error && <p className="error auth-error" role="alert">{error}</p>}
            <Button
              className="auth-submit"
              type="submit"
              variant="primary"
              size="lg"
              width="100%"
              label={signingUp ? "Hesap oluştur" : "Giriş yap"}
              isLoading={busy}
              endContent={<ArrowRight aria-hidden="true" size={17} />}
            />
          </form>

          <p className="auth-switch">
            {signingUp ? "Zaten hesabın var mı?" : "İlk kez mi kullanıyorsun?"}{" "}
            <button
              className="text-button"
              type="button"
              onClick={() => {
                setSigningUp(!signingUp);
                setError("");
              }}
              disabled={busy}
            >
              {signingUp ? "Giriş yap" : "Profil oluştur"}
            </button>
          </p>

          <ul className="auth-highlights" aria-hidden="true">
            <li><Clock size={14} />Ortak müsaitlik</li>
            <li><CheckCircle2 size={14} />Günlük yapılacaklar</li>
            <li><UsersRound size={14} />Kodla ekip paylaşımı</li>
          </ul>
        </section>
      </section>

      <CalendarPreview />
    </div>
  );
}

const previews: Record<number, { title: string; className: string; time?: string }> = {
  7: { title: "Ekip planı", className: "preview-team", time: "10:00" },
  8: { title: "Derin odak", className: "preview-personal", time: "14:00" },
  13: { title: "Tasarım", className: "preview-team", time: "11:30" },
  16: { title: "Planlama", className: "preview-personal", time: "09:30" },
  22: { title: "Sunum", className: "preview-team", time: "15:00" },
};

function CalendarPreview() {
  return (
    <figure className="auth-preview" aria-label="Takvim örneği">
      <div className="auth-preview-inner">
        <figcaption>
          <span className="preview-eyebrow">Sakin ritim, net zaman çizelgesi</span>
          <h2>Ayını bir bakışta gör</h2>
        </figcaption>

        <div className="preview-stage" aria-hidden="true">
          <div className="preview-float preview-float-top">
            <span className="preview-float-dot" />
            <span>Ortak saat önerisi · 3/3 müsait</span>
          </div>

          <section className="preview-sheet">
            <header className="preview-top">
              <div className="preview-top-left">
                <strong>Ekim 2026</strong>
                <span className="preview-top-pill">Tasarım Ekibi</span>
              </div>
              <CalendarDays size={18} />
            </header>
            <ol className="preview-grid">
              {["Pzt", "Sal", "Çar", "Per", "Cum", "Cmt", "Paz"].map((day) => (
                <li className="preview-weekday" key={day}>{day}</li>
              ))}
              {Array.from({ length: 35 }, (_, index) => {
                const day = index - 2;
                const preview = previews[day];
                return (
                  <li key={index} className={day === 13 ? "preview-day preview-active" : "preview-day"}>
                    {day > 0 && day <= 31 && (
                      <>
                        <time>{day}</time>
                        {preview && <small className={preview.className}>{preview.title}</small>}
                      </>
                    )}
                  </li>
                );
              })}
            </ol>
          </section>

          <div className="preview-float preview-float-bottom">
            <CheckCircle2 size={15} />
            <span>Bugünün yapılacakları · 2/3 tamamlandı</span>
          </div>
        </div>
      </div>
    </figure>
  );
}

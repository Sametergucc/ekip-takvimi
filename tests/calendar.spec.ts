import { randomUUID } from "node:crypto";
import { Temporal } from "@js-temporal/polyfill";
import { createClient } from "@supabase/supabase-js";
import { expect, test, type APIRequestContext, type APIResponse, type Locator } from "@playwright/test";

const password = "LocalCalendar-2026!!";
const period = "?from=2026-12-01&to=2027-01-01";
const createEmail = (name: string) => name + "-" + randomUUID().slice(0, 8) + "@example.com";
const timed = (title: string) => ({
  title, all_day: false, starts_at: "2026-12-14T09:00:00Z", ends_at: "2026-12-14T10:00:00Z",
});

async function expectDarkText(element: Locator) {
  await expect(element).toBeVisible();
  const lightestChannel = await element.evaluate((node) => {
    const canvas = document.createElement("canvas");
    const context = canvas.getContext("2d")!;
    context.fillStyle = getComputedStyle(node).color;
    context.fillRect(0, 0, 1, 1);
    return Math.max(...context.getImageData(0, 0, 1, 1).data.slice(0, 3));
  });
  expect(lightestChannel).toBeLessThan(120);
}

async function response<T>(reply: APIResponse, status = 200): Promise<T> {
  expect(reply.status(), await reply.text()).toBe(status);
  return (await reply.json()).data as T;
}

async function failure(reply: APIResponse, status: number, code: string) {
  expect(reply.status(), await reply.text()).toBe(status);
  expect((await reply.json()).error.code).toBe(code);
}

async function register(actor: APIRequestContext, email: string) {
  const payload = await response<{ authenticated: boolean }>(
    await actor.post("/api/auth/sign-up", { data: { email, password } }), 201,
  );
  expect(payload.authenticated).toBe(true);
  return response<{ user_id: string; email: string; time_zone: string }>(await actor.get("/api/me"));
}

async function team(actor: APIRequestContext, name: string) {
  return response<{ id: string; role: string; code: string }>(await actor.post("/api/teams", { data: { name } }), 201);
}

type Record = { id: string; title: string; version: number; created_by: string; updated_by: string; team_name: string | null };
async function event(actor: APIRequestContext, data: object) {
  return response<Record>(await actor.post("/api/events", { data }), 201);
}

test("Ekip kodu, kişisel erişim, üyelik iptali ve eşzamanlı düzenleme", async ({ playwright, baseURL }) => {
  const admin = await playwright.request.newContext({ baseURL });
  const member = await playwright.request.newContext({ baseURL });
  const other = await playwright.request.newContext({ baseURL });
  const adminEmail = createEmail("ayse");
  const memberEmail = createEmail("mehmet");
  const otherEmail = createEmail("deniz");

  await failure(await admin.get("/api/events" + period), 401, "authentication_required");
  await failure(await admin.post("/api/teams/join", { data: { code: "0".repeat(20) } }), 401, "authentication_required");
  const [adminProfile, memberProfile] = await Promise.all([
    register(admin, adminEmail), register(member, memberEmail), register(other, otherEmail),
  ]);
  const noteDay = "2026-12-14";
  const noteUrl = "/api/notes/" + noteDay;
  expect((await admin.put(noteUrl, { data: { text: "Kişisel not", color: "mint" } })).status()).toBe(204);
  expect(await response(await member.get("/api/notes"))).toEqual({});
  expect((await member.delete(noteUrl)).status()).toBe(204);
  expect(await response(await admin.get("/api/notes"))).toEqual({ [noteDay]: { text: "Kişisel not", color: "mint" } });

  const alpha = await team(admin, "Alfa");
  const beta = await team(other, "Beta");
  const gamma = await team(other, "Gama");
  expect(alpha.role).toBe("admin");

  const join = "/api/teams/join";
  const alphaCodePath = "/api/teams/" + alpha.id + "/code";
  const current = await response<{ code: string }>(await admin.post(alphaCodePath), 201);
  expect(current.code).not.toBe(alpha.code);
  await failure(await member.post(join, { data: { code: alpha.code } }), 404, "team_code_not_found");
  const formatted = current.code.toLowerCase().match(/.{4}/g)!.join("-");
  const acceptance = await Promise.all([
    member.post(join, { data: { code: formatted } }), member.post(join, { data: { code: formatted } }),
  ]);
  for (const reply of acceptance) expect(await response(reply)).toEqual({ team_id: alpha.id });
  expect(await response(await member.post(join, { data: { code: beta.code } }))).toEqual({ team_id: beta.id });
  expect(await response(await admin.post(join, { data: { code: beta.code } }))).toEqual({ team_id: beta.id });

  const shared = await event(admin, { ...timed("Alfa toplantısı"), team_id: alpha.id });
  const memberShared = await event(member, { ...timed("Mehmet'in ekip etkinliği"), team_id: alpha.id });
  const privacy = await event(admin, timed("Ayşe'nin kişisel etkinliği"));
  const memberPrivacy = await event(member, timed("Mehmet'in kişisel etkinliği"));
  const betaRecord = await event(other, { ...timed("Beta toplantısı"), team_id: beta.id });
  const gammaRecord = await event(other, { ...timed("Gama toplantısı"), team_id: gamma.id });

  const api = "/api/events/";
  const denied = (actor: APIRequestContext, record: Record) => Promise.all([
    actor.get(api + record.id).then((reply) => failure(reply, 404, "not_found")),
    actor.put(api + record.id, { data: { ...timed("Değişti"), version: record.version } }).then((reply) => failure(reply, 404, "not_found")),
    actor.delete(api + record.id, { data: { version: record.version } }).then((reply) => failure(reply, 404, "not_found")),
  ]);

  await denied(member, privacy);
  await denied(admin, memberPrivacy);
  await denied(other, shared);
  await failure(await other.post("/api/events", { data: { ...timed("Yetkisiz etkinlik"), team_id: alpha.id } }), 404, "not_found");
  await failure(await member.get("/api/events" + period + "&view=team&team_id=" + gamma.id), 404, "not_found");
  await failure(await member.post(alphaCodePath), 403, "forbidden");
  await failure(await member.delete("/api/teams/" + alpha.id + "/members/" + adminProfile.user_id), 403, "forbidden");

  const view = async (suffix = "") => response<Record[]>(await member.get("/api/events" + period + suffix));
  const ids = (events: Record[]) => events.map(({ id }) => id).sort();
  expect(ids(await view())).toEqual([shared.id, memberShared.id, memberPrivacy.id, betaRecord.id].sort());
  expect(ids(await view("&view=personal"))).toEqual([memberPrivacy.id]);
  expect(ids(await view("&view=team"))).toEqual([shared.id, memberShared.id, betaRecord.id].sort());
  expect(await view("&view=team&team_id=" + beta.id)).toEqual([expect.objectContaining({ id: betaRecord.id, team_name: "Beta" })]);
  expect(ids(await view())).not.toContain(gammaRecord.id);

  const sharedRead = await response<Record>(await member.get(api + shared.id));
  const updated = await response<Record>(await member.put(api + shared.id, { data: { ...timed("Yeni toplantı başlığı"), version: sharedRead.version } }));
  expect(updated).toMatchObject({ created_by: adminProfile.user_id, updated_by: memberProfile.user_id, version: 2 });
  await failure(await member.put(api + shared.id, {
    data: { ...timed("Kapsamı değiştir"), team_id: beta.id, version: updated.version },
  }), 400, "invalid_input");

  const race = await Promise.all([
    admin.put(api + shared.id, { data: { ...timed("Birinci güncelleme"), version: updated.version } }),
    member.put(api + shared.id, { data: { ...timed("İkinci güncelleme"), version: updated.version } }),
  ]);
  expect(race.map((reply) => reply.status()).sort()).toEqual([200, 409]);
  await failure(race.find((reply) => reply.status() === 409)!, 409, "event_version_conflict");
  const winner = await response<Record>(race.find((reply) => reply.status() === 200)!);
  expect(winner.version).toBe(3);
  expect(await response<Record>(await member.get(api + shared.id))).toMatchObject({ title: winner.title, version: winner.version });
  await failure(await admin.delete(api + shared.id, { data: { version: updated.version } }), 409, "event_version_conflict");
  expect((await member.delete(api + shared.id, { data: { version: winner.version } })).status()).toBe(204);

  // Check database permissions through Supabase's Data API as a real authenticated user.
  const raw = createClient(process.env.SUPABASE_URL!, process.env.SUPABASE_PUBLISHABLE_KEY!, {
    auth: { persistSession: false, autoRefreshToken: false },
  });
  expect((await raw.auth.signInWithPassword({ email: memberEmail, password })).error).toBeNull();
  expect(await raw.from("events").select("id").eq("id", privacy.id)).toMatchObject({ data: [], error: null });
  expect((await raw.from("events").update({ title: "Doğrudan güncelleme" }).eq("id", memberShared.id)).error?.code).toBe("42501");

  expect((await admin.delete("/api/teams/" + alpha.id + "/members/" + memberProfile.user_id)).status()).toBe(204);
  await denied(member, memberShared);
  await failure(await member.post(join, { data: { code: current.code } }), 404, "team_code_not_found");
  expect(ids(await view())).toEqual([memberPrivacy.id, betaRecord.id].sort());
  expect(await raw.from("events").select("id").eq("id", memberShared.id)).toMatchObject({ data: [], error: null });
  expect(await response<Record>(await admin.get(api + memberShared.id))).toMatchObject({ created_by: memberProfile.user_id });
  expect((await member.delete(api + memberPrivacy.id, { data: { version: memberPrivacy.version } })).status()).toBe(204);

  await Promise.all([admin.dispose(), member.dispose(), other.dispose()]);
});

test("Tarih kesişimi, hariç bitiş ve saat diliminden bağımsız tüm gün kayıtları", async ({ playwright, baseURL }) => {
  const actor = await playwright.request.newContext({ baseURL });
  const profile = await register(actor, createEmail("tarih"));
  expect(profile.time_zone).toBe("Europe/Istanbul");
  const carries = await event(actor, {
    title: "Aylar arası", all_day: true, start_date: "2026-11-29", end_date: "2026-12-02",
  });
  const exclusive = await event(actor, {
    title: "Önceki gün biter", all_day: true, start_date: "2026-11-29", end_date: "2026-12-01",
  });
  const timedCarry = await event(actor, {
    title: "Aralığa taşan saatli etkinlik", all_day: false, starts_at: "2026-11-30T20:55:00Z", ends_at: "2026-11-30T21:05:00Z",
  });
  const onlyInIstanbul = await event(actor, {
    title: "İstanbul'da 14 Aralık", all_day: false, starts_at: "2026-12-13T22:00:00Z", ends_at: "2026-12-13T23:00:00Z",
  });
  const allDay = await event(actor, {
    title: "14 Aralık tüm gün", all_day: true, start_date: "2026-12-14", end_date: "2026-12-15",
  });
  const ids = async (path: string) => (await response<Record[]>(await actor.get(path))).map(({ id }) => id);

  expect(await ids("/api/events" + period)).toEqual(expect.arrayContaining([carries.id, timedCarry.id]));
  expect(await ids("/api/events" + period)).not.toContain(exclusive.id);
  const oneDay = "/api/events?from=2026-12-14&to=2026-12-15";
  expect(await ids(oneDay)).toEqual(expect.arrayContaining([allDay.id, onlyInIstanbul.id]));
  const patched = await response<{ time_zone: string }>(await actor.patch("/api/me", { data: { time_zone: "America/Los_Angeles" } }));
  expect(patched.time_zone).toBe("America/Los_Angeles");
  expect(await ids(oneDay)).toEqual([allDay.id]);
  expect(await ids("/api/events?from=2026-12-15&to=2026-12-16")).not.toContain(allDay.id);
  await failure(await actor.post("/api/events", {
    data: { title: "Geçersiz aralık", all_day: true, start_date: "2026-12-15", end_date: "2026-12-15" },
  }), 400, "invalid_input");
  await failure(await actor.post("/api/teams", {
    headers: { Origin: "https://elsewhere.example" }, data: { name: "Ekip" },
  }), 403, "forbidden");
  await actor.dispose();
});

test("Tarayıcıdan doğrudan kayıt, kodla ekibe katılma ve takvim geçişi", async ({ page, browser, baseURL }) => {
  const email = createEmail("arayuz");
  const today = Temporal.Now.plainDateISO("Europe/Istanbul");
  await page.emulateMedia({ colorScheme: "dark" });
  await page.goto("/");
  await expect(page.getByRole("heading", { name: "Profilini oluştur" })).toBeVisible();
  await expect(page.getByLabel("Parola", { exact: true })).toHaveCount(0);
  await page.getByLabel("Ad", { exact: true }).fill("Deniz");
  await page.getByLabel("Soyad", { exact: true }).fill("Işık");
  await page.getByLabel("E-posta", { exact: true }).fill(email);
  await page.getByRole("button", { name: "Hesap oluştur" }).click();
  await expectDarkText(page.getByRole("heading", { name: "Takvimim" }));
  await expectDarkText(page.getByRole("button", { name: "Kişisel", exact: true }));
  await expect(page.getByText("Deniz Işık", { exact: true })).toBeVisible();
  await page.getByRole("button", { name: "Profilim", exact: true }).click();
  await page.reload();
  await expect(page.getByLabel("Ad", { exact: true })).toHaveValue("Deniz");
  await expect(page.getByLabel("Soyad", { exact: true })).toHaveValue("Işık");
  await page.getByLabel("Yeni parola").fill(password);
  await page.getByRole("button", { name: "Parolayı kaydet" }).click();
  await expect(page.getByText("Parola kaydedildi")).toBeVisible();
  await page.getByRole("button", { name: "Çıkış yap" }).click();
  await page.getByRole("button", { name: "Giriş yap", exact: true }).click();
  await page.getByLabel("E-posta", { exact: true }).fill(email);
  await page.getByLabel("Parola").fill(password);
  await page.getByRole("button", { name: "Giriş yap", exact: true }).click();

  await page.getByRole("button", { name: "Etkinlik ekle", exact: true }).click();
  await page.getByLabel("Başlık").fill("Kişisel plan");
  await page.getByRole("checkbox", { name: "Tüm gün", exact: true }).check();
  await page.getByRole("button", { name: "Kaydet", exact: true }).click();
  await expect(page.getByRole("button", { name: "Kişisel plan etkinliğini düzenle" })).toBeVisible();

  await page.getByRole("button", { name: "Ekibim", exact: true }).click();
  await page.getByLabel("Yeni ekip adı").fill("Tasarım");
  await page.getByRole("button", { name: "Ekip oluştur" }).click();
  await expect(page.getByRole("heading", { name: "Tasarım" })).toBeVisible();
  const code = await page.getByLabel("Paylaşılacak ekip kodu").inputValue();
  await expectDarkText(page.getByRole("button", { name: "Kodu kopyala", exact: true }));
  await expectDarkText(page.getByRole("button", { name: "Yeni ekip kodu oluştur", exact: true }));
  expect(code).toMatch(/^[0-9A-F]{4}(?:-[0-9A-F]{4}){4}$/);
  await page.getByRole("button", { name: "Takvimim", exact: true }).click();
  await page.getByRole("button", { name: "Tümü", exact: true }).click();
  await page.getByRole("button", { name: "Etkinlik ekle", exact: true }).click();
  await page.getByRole("combobox", { name: "Takvim", exact: true }).selectOption({ label: "Tasarım" });
  await page.getByLabel("Başlık").fill("Ekip toplantısı");
  await page.getByRole("button", { name: "Kaydet", exact: true }).click();
  await expect(page.getByRole("button", { name: "Ekip toplantısı etkinliğini düzenle" })).toBeVisible();
  await expect(page.getByRole("button", { name: "Kişisel plan etkinliğini düzenle" })).toBeVisible();

  const view = page.getByRole("combobox", { name: "Takvim görünümü" });
  await view.selectOption("day");
  const currentDay = today.toLocaleString("tr-TR", { day: "numeric", month: "long" });
  await page.getByRole("button", { name: `${currentDay} 09:00 için etkinlik ekle`, exact: true }).click();
  const dialog = page.getByRole("dialog", { name: "Etkinlik ekle" });
  await expect(dialog.getByLabel("Başlangıç", { exact: true })).toHaveValue(`${today}T09:00`);
  await dialog.getByLabel("Başlık").fill("Tasarım hazırlığı");
  await dialog.getByRole("button", { name: "Kaydet" }).click();
  const meetup = page.getByRole("button", { name: "Ekip toplantısı etkinliğini düzenle" });
  const prep = page.getByRole("button", { name: "Tasarım hazırlığı etkinliğini düzenle" });
  await expect(prep).toBeVisible();
  const a = (await meetup.boundingBox())!;
  const b = (await prep.boundingBox())!;
  expect(Math.abs(a.y - b.y)).toBeLessThan(1);
  expect(Math.abs(a.x - b.x)).toBeGreaterThan(Math.min(a.width, b.width));

  const search = page.getByRole("searchbox", { name: "Görünümde etkinlik ara" });
  await search.fill("TOPLANTI");
  await expect(meetup).toBeVisible();
  await expect(prep).toHaveCount(0);
  await search.clear();
  await page.getByRole("button", { name: "Sonraki dönem" }).click();
  await expect(page.getByText("Bu tarih aralığında etkinlik yok.")).toBeVisible();
  await page.getByRole("button", { name: "Bugün" }).click();
  await expect(meetup).toBeVisible();

  const teammate = await browser.newPage({ baseURL });
  await teammate.goto("/");
  await teammate.getByLabel("Ad", { exact: true }).fill("Ece");
  await teammate.getByLabel("Soyad", { exact: true }).fill("Akın");
  await teammate.getByLabel("E-posta", { exact: true }).fill(createEmail("uye"));
  await teammate.getByRole("button", { name: "Hesap oluştur" }).click();
  await teammate.getByRole("button", { name: "Ekibim", exact: true }).click();
  await teammate.getByLabel("Ekip kodu", { exact: true }).fill(code);
  await teammate.getByRole("button", { name: "Ekibe katıl" }).click();
  await expect(teammate.getByRole("heading", { name: "Tasarım" })).toBeVisible();
  await expect(teammate.getByText("Ece Akın", { exact: true }).last()).toBeVisible();
  await teammate.getByRole("button", { name: "Takvimim", exact: true }).click();
  await teammate.getByRole("button", { name: "Tümü", exact: true }).click();
  await expect(teammate.getByRole("button", { name: "Ekip toplantısı etkinliğini düzenle" })).toBeVisible();
  await expect(teammate.getByRole("button", { name: "Kişisel plan etkinliğini düzenle" })).toHaveCount(0);
  await teammate.close();

  await page.getByRole("button", { name: "Ekip", exact: true }).click();
  await expect(page.getByRole("button", { name: "Kişisel plan etkinliğini düzenle" })).toHaveCount(0);
  await expect(page.getByRole("button", { name: "Ekip toplantısı etkinliğini düzenle" })).toBeVisible();
  await page.getByRole("button", { name: "Kişisel", exact: true }).click();
  await expect(page.getByRole("button", { name: "Kişisel plan etkinliğini düzenle" })).toBeVisible();
  await expect(page.getByRole("button", { name: "Ekip toplantısı etkinliğini düzenle" })).toHaveCount(0);

  await page.setViewportSize({ width: 390, height: 844 });
  await expect(view).toBeVisible();
  expect(await page.evaluate(() => document.documentElement.scrollWidth)).toBeLessThanOrEqual(390);
  await page.getByRole("button", { name: "Notlarım", exact: true }).click();
  const monthTitle = page.locator(".toc-root [aria-hidden=false] > .toc-paper .toc-month-title");
  await expectDarkText(monthTitle);
  const originalMonth = await monthTitle.innerText();
  await page.getByRole("button", { name: "Tear off this month" }).click();
  await expect(monthTitle).not.toHaveText(originalMonth);
  await page.getByRole("button", { name: "Put the last sheet back" }).click();
  await expect(monthTitle).toHaveText(originalMonth);
  await page.getByRole("button", { name: /Pin a note on the/ }).click();
  const editor = page.getByRole("dialog", { name: "Note for this day" });
  await editor.getByRole("button", { name: "mint", exact: true }).click();
  await page.locator("textarea[aria-label='Note']:not([readonly])").fill("Toplantı notlarını toparla");
  const saveNote = page.waitForResponse((reply) => reply.request().method() === "PUT" && reply.url().includes("/api/notes/"));
  await editor.getByRole("button", { name: "Save", exact: true }).click();
  expect((await saveNote).status()).toBe(204);
  await page.reload();
  await expect(page.getByRole("button", { name: /Note: Toplantı notlarını toparla/ })).toBeVisible();
});

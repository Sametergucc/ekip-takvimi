import { randomUUID } from "node:crypto";
import { Temporal } from "@js-temporal/polyfill";
import { createClient } from "@supabase/supabase-js";
import { expect, test, type APIRequestContext, type APIResponse, type Locator } from "@playwright/test";
import type { Hackathon, HackathonFields } from "../src/lib/contracts";

const password = "LocalCalendar-2026!!";
const period = "?from=2026-12-01&to=2027-01-01";
const createEmail = (name: string) => name + "-" + randomUUID().slice(0, 8) + "@example.com";
const timed = (title: string) => ({
  title, all_day: false, starts_at: "2026-12-14T09:00:00Z", ends_at: "2026-12-14T10:00:00Z",
});

test("Plan sırası, ekip müsaitliği izni ve saatli yapılacakların tamamlanması", async ({ playwright, baseURL }) => {
  const [owner, member, outsider] = await Promise.all(Array.from({ length: 3 }, () => playwright.request.newContext({ baseURL })));
  try {
    await Promise.all([owner, member, outsider].map((actor) => register(actor, createEmail("plan"))));
    const shared = await team(owner, "Planlama");
    await response(await member.post("/api/teams/join", { data: { code: shared.code } }));
    const pending = await event(owner, { title: "Ortak hazırlık", all_day: false, is_task: true, team_id: shared.id, planning_minutes: 60 });
    const privatePlan = await event(owner, { title: "Kişisel taslak", all_day: false, planning_minutes: 45 });
    const day = Temporal.Now.plainDateISO("Europe/Istanbul").add({ days: 2 });
    const query = `?from=${day}&to=${day.add({ days: 7 })}&time_zone=Europe%2FIstanbul`;
    const schedule = `/api/events/${pending.id}/availability?from=${day}&time_zone=Europe%2FIstanbul`;
    const permissions = `/api/teams/${shared.id}/availability`;
    const memberBusy = await event(member, {
      title: "Özel ayrıntı", all_day: true, start_date: day.toString(), end_date: day.add({ days: 1 }).toString(),
    });

    expect(await response(await member.get("/api/events/queue"))).toEqual([expect.objectContaining({ id: pending.id, team_name: "Planlama" })]);
    expect(await response(await owner.get("/api/events/queue"))).toEqual(expect.arrayContaining([
      expect.objectContaining({ id: pending.id }), expect.objectContaining({ id: privatePlan.id }),
    ]));
    expect(await response(await owner.get("/api/events" + query))).toEqual([]);
    await failure(await outsider.get(schedule), 404, "not_found");
    await failure(await outsider.patch(permissions, { data: { share: true } }), 404, "not_found");
    await failure(await owner.get(`/api/events/${memberBusy.id}`), 404, "not_found");
    expect(await response(await owner.get(schedule))).toMatchObject({ checked: 1, total: 2 });

    expect(await response(await member.patch(permissions, { data: { share: true } }))).toBe(true);
    expect(await response(await member.get("/api/teams"))).toEqual([expect.objectContaining({ id: shared.id, share_availability: true })]);
    const availability = await response<{ total: number; checked: number; slots: { starts_at: string; ends_at: string; available: number }[] }>(await owner.get(schedule));
    expect(availability).toMatchObject({ checked: 2, total: 2, slots: expect.arrayContaining([expect.objectContaining({ available: 2 })]) });
    const slot = availability.slots[0];
    expect(Temporal.Instant.from(slot.starts_at).toZonedDateTimeISO("Europe/Istanbul").toPlainDate().equals(day)).toBe(false);
    expect(JSON.stringify(availability)).not.toContain("Özel ayrıntı");

    const path = `/api/events/${pending.id}`;
    const scheduled = await response<Record>(await owner.put(path, { data: {
      title: pending.title, version: pending.version, all_day: false, starts_at: slot.starts_at, ends_at: slot.ends_at,
    } }));
    expect(await response(await member.get("/api/events/queue"))).toEqual([]);
    expect(await response(await member.get("/api/events" + query + "&view=team&team_id=" + shared.id)))
      .toEqual([expect.objectContaining({ id: pending.id, is_task: true })]);
    const completed = await response<Record>(await member.patch(path, { data: { version: scheduled.version, completed: true } }));
    expect(completed).toMatchObject({ completed_at: expect.any(String), version: scheduled.version + 1 });
    await failure(await owner.patch(path, { data: { version: scheduled.version, completed: false } }), 409, "event_version_conflict");
    expect(await response(await owner.patch(path, { data: { version: completed.version, completed: false } }))).toMatchObject({ completed_at: null });
    expect(await response(await member.patch(permissions, { data: { share: false } }))).toBe(false);
  } finally {
    await Promise.all([owner.dispose(), member.dispose(), outsider.dispose()]);
  }
});

test("Farklı tarihe eklenen saatli etkinlik kayıttan sonra görünür", async ({ page }) => {
  await register(page.request, createEmail("etkinlik"));
  await page.goto("/");
  await page.getByRole("button", { name: "Etkinlik ekle", exact: true }).click();
  await page.getByLabel("Başlık").fill("Sonraki ay toplantısı");
  const day = Temporal.Now.plainDateISO("Europe/Istanbul").add({ months: 1, days: 2 }).toString();
  await page.getByLabel("Başlangıç", { exact: true }).fill(day + "T14:00");
  await expect(page.getByLabel("Bitiş", { exact: true })).toHaveValue(new RegExp(`^${day}T15:00(?::00)?$`));
  await page.getByRole("button", { name: "Kaydet", exact: true }).click();
  await expect(page.getByRole("status").filter({ hasText: "Etkinlik kaydedildi." })).toBeVisible();
  const dayTile = page.getByRole("region", { name: "Aylık takvim" }).getByRole("button", { pressed: true });
  await expect(dayTile).toContainText("Sonraki ay toplantısı");
  await expect(dayTile).toBeInViewport();
  await dayTile.click();
  const saved = page.getByRole("region", { name: "Günün ajandası" }).getByRole("button", { name: "Sonraki ay toplantısı etkinliğini düzenle" });
  await expect(saved).toBeVisible();
  await expect(saved).toContainText(/14:00\s*–\s*15:00/);
  await expect(saved).toBeInViewport();
});

test("Telefon ay takviminde açılır ve günün ajandası ile menü taşmadan çalışır", async ({ page }) => {
  await page.setViewportSize({ width: 320, height: 620 });
  await register(page.request, createEmail("mobil"));
  const day = Temporal.Now.plainDateISO("Europe/Istanbul");
  await event(page.request, {
    title: "Mobil toplantı", all_day: false,
    starts_at: `${day}T14:00:00+03:00`, ends_at: `${day}T15:00:00+03:00`,
  });
  await page.goto("/");

  const month = page.getByRole("region", { name: "Aylık takvim" });
  await expect(month).toBeInViewport();
  const today = month.getByRole("button", { pressed: true });
  await expect(today).toHaveAttribute("aria-current", "date");
  await expect(today).toContainText("Mobil toplantı");
  await today.click();
  const agenda = page.getByRole("region", { name: "Günün ajandası" });
  await expect(agenda.getByText("Mobil toplantı")).toBeVisible();
  await page.getByRole("button", { name: "Bu güne etkinlik ekle" }).click();
  await expect(page.getByLabel("Başlangıç", { exact: true })).toHaveValue(new RegExp(`^${day}T09:00`));
  await page.getByRole("button", { name: "Kapat", exact: true }).last().click();
  await page.getByRole("button", { name: "Etkinlik ara", exact: true }).click();
  const search = page.getByRole("searchbox", { name: "Görünümde etkinlik ara" });
  await expect(search).toBeFocused();
  await search.fill("eşleşmeyen kayıt");
  await expect(page.getByText("Eşleşen etkinlik yok")).toBeVisible();
  await search.press("Escape");
  await expect(search).toBeHidden();

  await page.getByRole("button", { name: "Sonraki ay" }).click();
  await expect(month.locator('[aria-current="date"]')).toHaveCount(0);
  await page.getByRole("button", { name: "Bugün" }).click();
  await expect(today).toHaveAttribute("aria-current", "date");

  const menu = page.getByRole("button", { name: "Takvim menüsü" });
  await menu.click();
  const navigation = page.getByRole("navigation", { name: "Mobil gezinme" });
  await expect(navigation.getByRole("button", { name: "Takvimim" })).toHaveAttribute("aria-current", "page");
  const scope = page.getByRole("combobox", { name: "Takvim filtresi" });
  await expect(scope).toHaveValue("all");
  await scope.selectOption("personal");
  await menu.click();
  const period = page.getByRole("combobox", { name: "Takvim görünümü" });
  await period.selectOption("week");
  await expect(page.getByRole("region", { name: "Haftanın ajandası" }).getByText("Mobil toplantı")).toBeVisible();
  await expect(page.getByRole("region", { name: "Saatli takvim" })).toHaveCount(0);
  await period.selectOption("month");
  await expect(month).toBeVisible();
  await menu.click();
  await period.selectOption("day");
  await page.getByRole("button", { name: "Saat çizelgesi", exact: true }).click();
  await expect(page.getByRole("region", { name: "Saatli takvim" })).toBeVisible();
  expect(await page.evaluate(() => document.documentElement.scrollWidth)).toBeLessThanOrEqual(320);
  await expect(navigation).toBeInViewport();
  await navigation.getByRole("button", { name: "Profilim" }).click();
  await expect(page.getByRole("button", { name: "Çıkış yap", exact: true })).toBeVisible();
});

test("Bugünün yapılacakları ve tarihsiz etkinliği tarayıcıdan planlama", async ({ page }) => {
  await register(page.request, createEmail("yapilacak"));
  await page.goto("/");
  const planner = page.getByRole("button", { name: "Planlayıcı", exact: true });
  const plannerDialog = page.getByRole("dialog");
  await planner.click();
  const today = page.getByRole("region", { name: "Bugünün yapılacakları" });
  await today.getByRole("button", { name: "Yapılacak ekle", exact: true }).click();
  await page.getByLabel("Başlık").fill("Dosyaları hazırla");
  await page.getByRole("button", { name: "Kaydet", exact: true }).click();
  await planner.click();
  const done = today.getByRole("checkbox", { name: "Dosyaları hazırla tamamlandı" });
  await done.click();
  await expect(done).toBeChecked();
  await expect(done).toBeEnabled();
  await expect(today.getByText("1/1 tamamlandı")).toBeVisible();
  await page.keyboard.press("Escape");
  await expect(plannerDialog).toBeHidden();
  const period = page.getByRole("combobox", { name: "Takvim görünümü" });
  await period.selectOption("week");
  await expect(page.getByRole("region", { name: "Saatli takvim" }).getByText("Dosyaları hazırla")).toBeVisible();
  await period.selectOption("day");
  await expect(page.getByRole("region", { name: "Saatli takvim" })).toBeVisible();
  await period.selectOption("month");
  await expect(page.getByRole("region", { name: "Aylık takvim" })).toBeVisible();

  await planner.click();
  const queue = page.getByRole("region", { name: "Planlanacaklar" });
  await queue.getByRole("button", { name: "Sıraya ekle" }).click();
  await page.getByLabel("Başlık").fill("Planlama oturumu");
  await page.getByRole("button", { name: "Kaydet", exact: true }).click();
  await planner.click();
  await queue.getByRole("button", { name: "Planlama oturumu için saat planla" }).click();
  await page.getByRole("region", { name: "Müsait saatler" }).getByRole("button", { name: /saati seç/ }).first().click();
  await expect(page.getByLabel("Başlangıç", { exact: true })).not.toHaveValue("");
  await page.getByRole("button", { name: "Kaydet", exact: true }).click();
  await expect(page.getByRole("button", { name: "Planlama oturumu etkinliğini düzenle" })).toBeVisible();
  await expect(queue.getByRole("button", { name: "Planlama oturumu için saat planla" })).toHaveCount(0);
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

test("Bölümlere kaydedilen kişisel notlar yalnızca sahibine görünür", async ({ playwright, baseURL }) => {
  const owner = await playwright.request.newContext({ baseURL });
  const other = await playwright.request.newContext({ baseURL });
  try {
    await register(owner, createEmail("not"));
    await register(other, createEmail("not-uye"));
    const id = randomUUID();
    const fields = { section: "ideas", title: "Etkinlik fikirleri", content: "İlk taslak\nİkinci satır" };
    const route = "/api/personal-notes";
    const noteRoute = `${route}/${id}`;
    const created = await response(await owner.post(route, { data: { ...fields, id } }), 201);
    expect(await response(await owner.post(route, { data: { ...fields, id } }), 201)).toEqual(created);
    expect(await response(await owner.get(route))).toEqual([created]);
    expect(await response(await other.get(route))).toEqual([]);
    await failure(await other.put(noteRoute, { data: { ...fields, version: 1 } }), 404, "not_found");
    await failure(await other.delete(noteRoute, { data: { version: 1 } }), 404, "not_found");
    const moved = { ...fields, section: "meetings" };
    expect(await response(await owner.put(noteRoute, { data: { ...moved, version: 1 } })))
      .toMatchObject({ ...moved, id, version: 2 });
    await failure(await owner.put(noteRoute, { data: { ...fields, version: 1 } }), 409, "note_version_conflict");
    expect((await owner.delete(noteRoute, { data: { version: 2 } })).status()).toBe(204);
    expect(await response(await owner.get(route))).toEqual([]);
  } finally {
    await Promise.all([owner.dispose(), other.dispose()]);
  }
});

test("Paylaşılan notu yalnızca ekip üyeleri görür ve yazarı düzenler", async ({ playwright, baseURL }) => {
  const [owner, member, outsider] = await Promise.all(Array.from({ length: 3 }, () => playwright.request.newContext({ baseURL })));
  try {
    const [, memberProfile] = await Promise.all([owner, member, outsider].map((actor) => register(actor, createEmail("ekip-notu"))));
    const shared = await team(owner, "Not ekibi");
    await response(await member.post("/api/teams/join", { data: { code: shared.code } }));
    const route = "/api/personal-notes";
    const teamRoute = `${route}?team_id=${shared.id}`;
    const id = randomUUID();
    const fields = { section: "meetings", title: "Kararlar", content: "Sunum perşembe günü." };
    await response(await owner.post(route, { data: { ...fields, id } }), 201);
    expect(await response(await member.get(teamRoute))).toEqual([]);

    const published = await response(await owner.put(`${route}/${id}`, { data: { ...fields, team_id: shared.id, version: 1 } }));
    expect(await response(await member.get(teamRoute))).toEqual([published]);
    expect(await response(await owner.get(route))).toEqual([]);
    await failure(await outsider.get(teamRoute), 403, "forbidden");
    await failure(await outsider.post(route, { data: { ...fields, id: randomUUID(), team_id: shared.id } }), 403, "forbidden");
    await failure(await member.put(`${route}/${id}`, { data: { ...fields, version: 2 } }), 404, "not_found");
    await failure(await member.delete(`${route}/${id}`, { data: { version: 2 } }), 404, "not_found");

    const restored = await response(await owner.put(`${route}/${id}`, { data: { ...fields, team_id: null, version: 2 } }));
    expect(await response(await member.get(teamRoute))).toEqual([]);
    expect(await response(await owner.get(route))).toEqual([restored]);

    await response(await member.post(route, { data: { ...fields, id: randomUUID(), team_id: shared.id } }), 201);
    expect(await response(await owner.get(teamRoute))).toHaveLength(1);
    const revoked = await owner.delete(`/api/teams/${shared.id}/members/${memberProfile.user_id}`);
    expect(revoked.status()).toBe(204);
    await failure(await member.get(teamRoute), 403, "forbidden");
  } finally {
    await Promise.all([owner.dispose(), member.dispose(), outsider.dispose()]);
  }
});

test("Hackathon oluşturma, ekip erişimi ve son tarih doğrulaması", async ({ page, playwright, baseURL }) => {
  const member = await playwright.request.newContext({ baseURL });
  const memberEmail = createEmail("hackathon-uye");
  try {
    await register(page.request, createEmail("hackathon-admin"));
    const memberProfile = await register(member, memberEmail);
    const primary = await team(page.request, "Hackathon Ekibi");
    const secondary = await team(page.request, "İkinci Ekip");
    const path = "/api/teams/" + primary.id + "/hackathons";
    const fields: HackathonFields = {
      title: "Takvim Hackathonu",
      application_deadline: "2027-02-12",
      submission_deadline: "2027-02-20",
      note: "Ekiple prototipi hazırlayalım.",
      application_url: "https://example.com/basvuru",
    };

    await failure(await member.get(path), 403, "forbidden");
    await failure(await member.post(path, { data: fields }), 403, "forbidden");
    await failure(await page.request.post(path, { data: { ...fields, application_url: "javascript:alert(1)" } }), 400, "invalid_input");
    await failure(await page.request.post(path, { data: { ...fields, submission_deadline: "2027-02-11" } }), 400, "invalid_input");

    await page.goto("/?gorunum=ekibim");
    await page.getByRole("button", { name: "Hackathonlar", exact: true }).click();
    const teamPicker = page.getByLabel("Ekip seç", { exact: true });
    await teamPicker.selectOption(primary.id);
    await page.getByRole("button", { name: "Yeni hackathon" }).click();
    const editor = page.getByRole("dialog", { name: "Yeni hackathon" });
    await editor.getByLabel("Hackathon adı").fill(fields.title);
    await editor.getByLabel("Son başvuru tarihi").fill(fields.application_deadline);
    await editor.getByLabel("Son teslim tarihi").fill("2027-02-11");
    await editor.getByLabel("Hackathon notu").fill(fields.note!);
    await editor.getByLabel("Başvuru bağlantısı").fill(fields.application_url!);
    await editor.getByRole("button", { name: "Kaydet" }).click();
    await expect(editor.getByRole("alert")).toHaveText("Son teslim tarihi son başvuru tarihinden önce olamaz.");
    await editor.getByLabel("Son teslim tarihi").fill(fields.submission_deadline);
    await editor.getByRole("button", { name: "Kaydet" }).click();
    const heading = page.getByRole("heading", { name: fields.title });
    await expect(heading).toBeVisible();
    await expect(page.getByText("12 Şubat 2027")).toBeVisible();
    await expect(page.getByText("20 Şubat 2027")).toBeVisible();
    await expect(page.getByText(fields.note!)).toBeVisible();
    await expect(page.getByRole("link", { name: /Başvuru bağlantısı/ })).toHaveAttribute("href", fields.application_url!);

    const [created] = await response<Hackathon[]>(await page.request.get(path));
    expect(created).toMatchObject({ ...fields, team_id: primary.id, version: 1 });
    await teamPicker.selectOption(secondary.id);
    await expect(heading).toHaveCount(0);
    await expect(page.getByText("Bu ekipte henüz hackathon yok.")).toBeVisible();
    await teamPicker.selectOption(primary.id);
    await expect(heading).toBeVisible();
    await failure(await page.request.delete(`/api/teams/${secondary.id}/hackathons/${created.id}`, { data: { version: 1 } }), 404, "not_found");

    const raw = createClient(process.env.SUPABASE_URL!, process.env.SUPABASE_PUBLISHABLE_KEY!, {
      auth: { persistSession: false, autoRefreshToken: false },
    });
    expect((await raw.auth.signInWithPassword({ email: memberEmail, password })).error).toBeNull();
    expect(await raw.from("team_hackathons").select("id").eq("id", created.id)).toMatchObject({ data: [], error: null });
    await response(await member.post("/api/teams/join", { data: { code: primary.code } }));
    expect(await response<Hackathon[]>(await member.get(path))).toEqual([created]);
    const updatedFields = { ...fields, note: "Sunum taslağı hazır." };
    const resource = path + "/" + created.id;
    const updated = await response<Hackathon>(await member.put(resource, { data: { ...updatedFields, version: 1 } }));
    expect(updated).toMatchObject({ ...updatedFields, version: 2 });
    await failure(await page.request.put(resource, { data: { ...fields, version: 1 } }), 409, "hackathon_version_conflict");
    expect((await raw.from("team_hackathons").update({ team_id: secondary.id }).eq("id", created.id)).error?.code).toBe("42501");

    await page.reload();
    await expect(page.getByRole("heading", { name: "Hackathonlar" })).toBeVisible();
    await teamPicker.selectOption(primary.id);
    await expect(page.getByText(updatedFields.note)).toBeVisible();
    expect((await page.request.delete(`/api/teams/${primary.id}/members/${memberProfile.user_id}`)).status()).toBe(204);
    await failure(await member.delete(resource, { data: { version: 2 } }), 403, "forbidden");
    expect(await raw.from("team_hackathons").select("id").eq("id", created.id)).toMatchObject({ data: [], error: null });

    await page.getByRole("button", { name: fields.title + " kaydını düzenle" }).click();
    const saved = page.getByRole("dialog", { name: "Hackathonu düzenle" });
    await expect(saved.getByLabel("Hackathon notu")).toHaveValue(updatedFields.note);
    page.once("dialog", (dialog) => dialog.accept());
    await saved.getByRole("button", { name: "Sil", exact: true }).click();
    await expect(page.getByText("Bu ekipte henüz hackathon yok.")).toBeVisible();
  } finally {
    await member.dispose();
  }
});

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
  const month = page.getByRole("region", { name: "Aylık takvim" });
  const todayTile = month.locator('[aria-current="date"]');
  await expect(month).toBeVisible();
  await expect(page.getByRole("combobox", { name: "Takvim görünümü" })).toHaveValue("month");
  await expect(page.getByRole("button", { name: "Tümü", exact: true })).toHaveAttribute("aria-pressed", "true");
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
  await expect(todayTile).toContainText("Kişisel plan");

  await page.getByRole("button", { name: "Ekibim", exact: true }).click();
  await page.getByLabel("Yeni ekip adı").fill("Tasarım");
  await page.getByRole("button", { name: "Ekip oluştur" }).click();
  await expect(page.getByRole("heading", { name: "Tasarım" })).toBeVisible();
  const code = await page.getByLabel("Paylaşılacak ekip kodu").inputValue();
  await expectDarkText(page.getByRole("button", { name: "Kodu kopyala", exact: true }));
  await expectDarkText(page.getByRole("button", { name: "Yeni ekip kodu oluştur", exact: true }));
  expect(code).toMatch(/^[0-9A-F]{4}(?:-[0-9A-F]{4}){4}$/);
  await page.getByRole("button", { name: "Takvimim", exact: true }).click();
  await expect(page.getByRole("button", { name: "Tümü", exact: true })).toHaveAttribute("aria-pressed", "true");
  await page.getByRole("button", { name: "Etkinlik ekle", exact: true }).click();
  await page.getByRole("combobox", { name: "Takvim", exact: true }).selectOption({ label: "Tasarım" });
  await page.getByLabel("Başlık").fill("Ekip toplantısı");
  await page.getByRole("button", { name: "Kaydet", exact: true }).click();
  await expect(todayTile).toContainText("Ekip toplantısı");
  await expect(todayTile).toContainText("Kişisel plan");
  const search = page.getByRole("searchbox", { name: "Görünümde etkinlik ara" });
  await search.fill("TOPLANTI");
  await expect(todayTile).toContainText("Ekip toplantısı");
  await expect(todayTile).not.toContainText("Kişisel plan");
  await search.press("Escape");

  const view = page.getByRole("combobox", { name: "Takvim görünümü" });
  await view.selectOption("day");
  const currentDay = today.toLocaleString("tr-TR", { day: "numeric", month: "long" });
  await page.getByRole("button", { name: `${currentDay} 10:00 için etkinlik ekle`, exact: true }).click();
  const dialog = page.getByRole("dialog", { name: "Etkinlik ekle" });
  const start = dialog.getByLabel("Başlangıç", { exact: true });
  await expect(start).toHaveValue(`${today}T10:00`);
  await start.fill(`${today}T09:00`);
  await expect(dialog.getByLabel("Bitiş", { exact: true })).toHaveValue(`${today}T10:00`);
  await dialog.getByLabel("Başlık").fill("Tasarım hazırlığı");
  await dialog.getByRole("button", { name: "Kaydet" }).click();
  const meetup = page.getByRole("button", { name: "Ekip toplantısı etkinliğini düzenle" });
  const prep = page.getByRole("button", { name: "Tasarım hazırlığı etkinliğini düzenle" });
  await expect(prep).toBeVisible();
  const a = (await meetup.boundingBox())!;
  const b = (await prep.boundingBox())!;
  expect(Math.abs(a.y - b.y)).toBeLessThan(1);
  expect(Math.abs(a.x - b.x)).toBeGreaterThan(Math.min(a.width, b.width));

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
  await expect(teammate.getByRole("button", { name: "Tümü", exact: true })).toHaveAttribute("aria-pressed", "true");
  const teammateMonth = teammate.getByRole("region", { name: "Aylık takvim" });
  await expect(teammateMonth.locator('[aria-current="date"]')).toContainText("Ekip toplantısı");
  await expect(teammateMonth.getByText("Kişisel plan", { exact: true })).toHaveCount(0);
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
  await expect(page.getByRole("heading", { name: "Notlarım" })).toBeVisible();
  await expect(page.getByRole("region", { name: "Ay yapraklı takvim" })).toHaveCount(0);
  const meetings = page.getByRole("button", { name: "Toplantılar", exact: true });
  await meetings.click();
  await expect(meetings).toHaveAttribute("aria-pressed", "true");
  const createNote = page.getByRole("button", { name: "Not ekle", exact: true });
  const noteEditor = page.getByRole("dialog");
  await expect(noteEditor).toHaveCount(0);
  await createNote.click();
  const noteContent = noteEditor.getByRole("textbox", { name: "Not", exact: true });
  await expect(noteContent).toBeFocused();
  await noteContent.fill("Toplantı notlarını toparla\nSunum dosyasını paylaş");
  await noteContent.press("Escape");
  await expect(noteEditor).toBeHidden();
  await expect(createNote).toBeFocused();
  await createNote.click();
  await expect(noteContent).toHaveValue("Toplantı notlarını toparla\nSunum dosyasını paylaş");
  const saveNote = page.waitForResponse((reply) => reply.request().method() === "POST" && reply.url().endsWith("/api/personal-notes"));
  await page.getByRole("button", { name: "Notu kaydet", exact: true }).click();
  expect((await saveNote).status()).toBe(201);
  await page.reload();
  await meetings.click();
  await page.getByRole("button", { name: "Toplantı notlarını toparla notunu aç" }).click();
  await expect(noteContent).toHaveValue("Toplantı notlarını toparla\nSunum dosyasını paylaş");
});

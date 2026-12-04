// Daglig motivation: sender et citat som push-notifikation kl. 15:30 dansk tid.
// Kaldes af pg_cron (med x-cron-secret) eller fra appen med brugerens login for at sende en test.
import webpush from "npm:web-push@3.6.7";
import { createClient } from "npm:@supabase/supabase-js@2";

const QUOTES = [
  // Sjove
  "YOLO, it's time to get swolo 🏋️", "Ready to get sweaty?", "Sweat is just fat crying. Make it cry.",
  "Your muscles called. They miss you.", "Do it for the pump.", "Sore today, strong tomorrow.",
  "Excuse me, do you even lift? Prove it today.", "Biceps don't grow on the couch.",
  "Leg day is coming. Don't run. Actually, do run. It's cardio.", "Eat. Sleep. Lift. Repeat.",
  "Let's turn those \"I wish\" into \"I did\".", "Shake that protein, not your confidence.",
  "The barbell is lonely. Go say hi.", "Calories don't burn themselves.",
  "Warning: a gains session is scheduled for today.", "Mirror selfie later. Workout first.",
  "Plates on, excuses off.", "Netflix will wait. Your gains won't.", "Rest day? Nice try. Check the program.",
  "Time to make the weights jealous of your consistency.", "Light weight, baby!!! 💪",
  "Roses are red, violets are blue, can you lift 225 too? 😂", "Be the person your dog thinks you are. 🐶",
  // Motiverende
  "The only bad workout is the one that didn't happen.", "Discipline beats motivation every single day.",
  "One more rep. Always one more rep.", "Small progress is still progress.",
  "You don't have to be extreme, just consistent.", "Stronger than yesterday. That's the whole game.",
  "Your future self is watching. Make him proud.", "Hard work is quiet. Results are loud.",
  "Show up. Even when it's heavy.", "Progress, not perfection.", "Champions train, losers complain.",
  "Earn your rest.", "You never regret a workout.", "The weight won't lift itself.", "Today's pain is tomorrow's power.",
  // Dansk
  "Op af sofaen, ned i squat 💪", "Der er ingen genvej til gains. Kun gentagelser.", "Svedig i dag, stærk i morgen.",
  "Jern kalder. Skal du tage den?", "En træning om dagen holder sofaen på afstand.",
  // Disciplin og vane
  "Discipline is the highest form of self-respect. 🔥",
  "You don't rise to the level of your goals. You fall to the level of your habits.",
  "The curse of discipline: every day looks the same. The reward: you don't.",
  "The work no one sees creates the results everyone notices.",
  "Do what's hard, and life gets easy. Do what's easy, and life gets hard.",
  "No man is free who cannot control himself.", "Vision without execution is hallucination. Go execute.",
  "Comfort is a slow disease. Go get uncomfortable.",
  // Kamp og modstand
  "The arrow that flies furthest was pulled back the most.", "Airplanes take off against the wind, not with it. ✈️",
  "The more you sweat in training, the less you bleed in battle.", "Sweat saves blood.",
  "Tough times don't last. Tough people do.", "All want the crown. Few want the war. 👑",
  "If it doesn't challenge you, it doesn't change you.",
  "When you're close to breaking down, you're close to breaking through.",
  "If the weight doesn't scare you a little, it's not heavy enough.",
  "Better a warrior in a garden than a gardener in a war.",
  "Why do we fall? So we can learn to pick ourselves back up.", "Until death, all defeat is psychological.",
  // Hård tone
  "The only man who ever beat you offers a rematch every morning. Take it.",
  "Graves are filled with men who thought they had more time.",
  "There's no peace for the man who has seen what he could have become.",
  "Your laziness is disrespectful to those who believe in you.",
  "Never call me lucky. I failed more times than you've tried.", "You want the reward but not the journey?",
  "No one is coming to save you. Go lift.", "Dead men hesitate. Get to living.", "Be strong enough to be gentle.",
  "Do what others won't today, so you can do what others can't tomorrow.",
  "If you can't fly, run. If you can't run, walk. If you can't walk, crawl. Just keep moving.",
  // Stoisk
  "We suffer more in imagination than in reality.", "You can't control the wind, only your sail.",
  "It's a shame to grow old without seeing the strength your body is capable of.",
  "A man who avoids suffering is a slave to comfort.",
  "Don't disturb yourself by imagining your whole life at once. Just this workout.",
  "God will steer, but you must row. 🚣",
];

// Fast blandet rækkefølge, så der går hele listen igennem, før et citat gentages
function shuffled<T>(arr: T[], seed: number): T[] {
  const a = arr.slice();
  let s = seed >>> 0;
  const rnd = () => { s = (s + 0x6d2b79f5) >>> 0; let t = s; t = Math.imul(t ^ (t >>> 15), t | 1); t ^= t + Math.imul(t ^ (t >>> 7), t | 61); return ((t ^ (t >>> 14)) >>> 0) / 4294967296; };
  for (let i = a.length - 1; i > 0; i--) { const j = Math.floor(rnd() * (i + 1)); [a[i], a[j]] = [a[j], a[i]]; }
  return a;
}
const ORDER = shuffled(QUOTES, 20261204);

function cph(d = new Date()) {
  const p = Object.fromEntries(new Intl.DateTimeFormat("en-CA", { timeZone: "Europe/Copenhagen", year: "numeric", month: "2-digit", day: "2-digit", hour: "2-digit", hour12: false }).formatToParts(d).map((x) => [x.type, x.value]));
  return { date: `${p.year}-${p.month}-${p.day}`, hour: Number(p.hour) % 24 };
}
const quoteOfDay = (date: string) => ORDER[Math.floor(Date.parse(date + "T00:00:00Z") / 864e5) % ORDER.length];

const cors = {
  "Access-Control-Allow-Origin": "*",
  "Access-Control-Allow-Headers": "authorization, x-client-info, apikey, content-type, x-cron-secret",
  "Access-Control-Allow-Methods": "POST, OPTIONS",
};
const json = (b: unknown, status = 200) => new Response(JSON.stringify(b), { status, headers: { ...cors, "Content-Type": "application/json" } });

Deno.serve(async (req) => {
  if (req.method === "OPTIONS") return new Response("ok", { headers: cors });
  const url = Deno.env.get("SUPABASE_URL")!;
  const admin = createClient(url, Deno.env.get("SUPABASE_SERVICE_ROLE_KEY")!, { auth: { persistSession: false } });
  const { data: sec, error: secErr } = await admin.from("app_secrets").select("name,value");
  if (secErr) return json({ error: "config" }, 500);
  const S = Object.fromEntries((sec ?? []).map((r) => [r.name, r.value]));

  let userId: string | null = null;
  const body = await req.json().catch(() => ({}));
  if (req.headers.get("x-cron-secret") === S.cron_secret) {
    // Kører kl. 13:30 og 14:30 UTC; kun den, der rammer 15:30 dansk tid (sommer/vinter), sender
    if (!body.force && cph().hour !== 15) return json({ skipped: "not 15:30 in Copenhagen" });
  } else {
    const token = (req.headers.get("authorization") ?? "").replace(/^Bearer\s+/i, "");
    const { data } = await admin.auth.getUser(token);
    if (!data?.user) return json({ error: "unauthorized" }, 401);
    userId = data.user.id;
  }

  webpush.setVapidDetails("mailto:noreply@progresslog.app", S.vapid_public, S.vapid_private);
  let q = admin.from("push_subscriptions").select("endpoint,p256dh,auth");
  if (userId) q = q.eq("user_id", userId);
  const { data: subs, error } = await q;
  if (error) return json({ error: error.message }, 500);

  const text = userId ? QUOTES[Math.floor(Math.random() * QUOTES.length)] : quoteOfDay(cph().date);
  const payload = JSON.stringify({ title: "Progress Log 💪", body: text, url: "./#traen" });
  let sent = 0, removed = 0, failed = 0;
  await Promise.all((subs ?? []).map(async (s) => {
    try {
      await webpush.sendNotification({ endpoint: s.endpoint, keys: { p256dh: s.p256dh, auth: s.auth } }, payload, { TTL: 6 * 3600, urgency: "normal" });
      sent++;
    } catch (e) {
      const code = (e as { statusCode?: number }).statusCode;
      if (code === 404 || code === 410) { await admin.from("push_subscriptions").delete().eq("endpoint", s.endpoint); removed++; }
      else { failed++; console.error("push failed", code, (e as Error).message); }
    }
  }));
  return json({ quote: text, sent, removed, failed });
});

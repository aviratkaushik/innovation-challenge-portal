import { createApp } from "./app.js";
import { config } from "./config.js";
import { sendDeadlineReminders } from "./services/notificationService.js";

createApp().listen(config.port, () => {
  console.log(`API listening on http://localhost:${config.port}`);
});

// FR-051: check for upcoming deadlines at start-up and every 15 minutes. Each reminder is sent once
// (deduplicated per user and deadline), so restarting the server never repeats them.
const REMINDER_INTERVAL_MS = 15 * 60 * 1000;
async function runReminders() {
  try {
    const sent = await sendDeadlineReminders();
    if (sent > 0) console.log(`Sent ${sent} deadline reminder(s).`);
  } catch (err) {
    console.error("Deadline reminders failed:", err); // never stops the API
  }
}
void runReminders();
setInterval(runReminders, REMINDER_INTERVAL_MS).unref();

// Dates in messages are shown in campus time (IST), whatever the server's time zone.
export const formatDateTime = (d: Date | null) =>
  d ? d.toLocaleString("en-IN", { dateStyle: "medium", timeStyle: "short", timeZone: "Asia/Kolkata" }) : "not set";

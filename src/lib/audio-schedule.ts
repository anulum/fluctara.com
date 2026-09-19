// SPDX-License-Identifier: AGPL-3.0-or-later
// Commercial license available
// © Concepts 1996–2026 Miroslav Šotek. All rights reserved.
// © Code 2020–2026 Miroslav Šotek. All rights reserved.
// ORCID: 0009-0009-3560-0851
// Contact: www.anulum.li | protoscience@anulum.li
// Fluctara — Calendar reminders for an explicit weekly audio plan

import type { AudioScheduleWeek } from "@/lib/api";

function calendarTime(value: string): string {
  const parsed = new Date(value);
  if (Number.isNaN(parsed.getTime())) throw new Error("Invalid schedule timestamp");
  return parsed.toISOString().replace(/[-:]/g, "").replace(/\.\d{3}/, "");
}

function escaped(value: string): string {
  return value.replace(/\\/g, "\\\\").replace(/\n/g, "\\n").replace(/,/g, "\\,").replace(/;/g, "\\;");
}

function folded(line: string): string {
  // Exported values are ASCII; continuation lines include the leading space.
  if (line.length <= 75) return line;
  const pieces = [line.slice(0, 75)];
  for (let offset = 75; offset < line.length; offset += 74) {
    pieces.push(` ${line.slice(offset, offset + 74)}`);
  }
  return pieces.join("\r\n");
}

/** Export actual VALARM entries; the calendar app, not Fluctara, delivers them. */
export function weeklyCalendar(week: AudioScheduleWeek, now = new Date()): string {
  const lines = [
    "BEGIN:VCALENDAR",
    "VERSION:2.0",
    "PRODID:-//Fluctara//Personal Audio Schedule//EN",
    "CALSCALE:GREGORIAN",
    "METHOD:PUBLISH",
  ];
  for (const slot of week.slots) {
    const minutes = Math.round((Date.parse(slot.start) - Date.parse(slot.remind_at)) / 60_000);
    if (!Number.isFinite(minutes) || minutes < 0 || minutes > 60) {
      throw new Error("Invalid reminder interval");
    }
    lines.push(
      "BEGIN:VEVENT",
      `UID:${escaped(`${slot.id}@schedule.fluctara.local`)}`,
      `DTSTAMP:${calendarTime(now.toISOString())}`,
      `DTSTART:${calendarTime(slot.start)}`,
      `DTEND:${calendarTime(slot.end)}`,
      `SUMMARY:${slot.goal === "focus" ? "Focus" : "Wind-down"} audio plan`,
      "DESCRIPTION:Optional personal listening plan. Open Fluctara to start a session.",
      "BEGIN:VALARM",
      "ACTION:DISPLAY",
      "DESCRIPTION:Fluctara audio plan reminder",
      `TRIGGER:-PT${minutes}M`,
      "END:VALARM",
      "END:VEVENT",
    );
  }
  lines.push("END:VCALENDAR");
  return `${lines.map(folded).join("\r\n")}\r\n`;
}

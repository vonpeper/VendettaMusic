"use server"

import { requireAdminMsg } from "@/lib/auth-guards"
import {
  runTestPushBroadcast,
  runTodayShowReminder,
  runWeekShowsReminder,
} from "@/lib/push-reminders"

export async function sendTodayShowReminderAction() {
  const denied = await requireAdminMsg()
  if (denied) return denied
  return runTodayShowReminder()
}

export async function sendWeekShowsReminderAction() {
  const denied = await requireAdminMsg()
  if (denied) return denied
  return runWeekShowsReminder()
}

export async function testPushBroadcastAction() {
  const denied = await requireAdminMsg()
  if (denied) return denied
  return runTestPushBroadcast()
}

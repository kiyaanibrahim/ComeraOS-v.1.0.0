import { DEFAULT_REVENUE_FEE_RATE, type DutyTariff } from "@/lib/flow/duty"
import type { FlowClient } from "@/lib/flow/use-business"

export async function loadDutyConfig(supabase: FlowClient, businessId: string) {
  const [settingsRes, tariffRes, rateRes] = await Promise.all([
    supabase.from("duty_settings").select("revenue_fee_rate").eq("business_id", businessId).maybeSingle(),
    supabase.from("duty_tariffs").select("id, hs_code, description, duty_rate").eq("business_id", businessId).order("hs_code"),
    supabase
      .from("duty_preferential_rates")
      .select("id, tariff_id, agreement, country_of_origin, duty_rate")
      .eq("business_id", businessId)
      .order("agreement"),
  ])
  const error = settingsRes.error || tariffRes.error || rateRes.error
  if (error) throw new Error(error.message)
  const rates = (rateRes.data ?? []).map((rate) => ({ ...rate, duty_rate: Number(rate.duty_rate) }))
  const tariffs: DutyTariff[] = (tariffRes.data ?? []).map((tariff) => ({
    ...tariff,
    duty_rate: Number(tariff.duty_rate),
    preferential: rates.filter((rate) => rate.tariff_id === tariff.id),
  }))
  return {
    revenueFeeRate: settingsRes.data ? Number(settingsRes.data.revenue_fee_rate) : DEFAULT_REVENUE_FEE_RATE,
    tariffs,
  }
}

export type ConfirmedDuty = { total: number; lines: Record<string, number> }

export async function loadConfirmedDuty(supabase: FlowClient, shipmentId: string): Promise<ConfirmedDuty | null> {
  const duty = await supabase
    .from("shipment_duties")
    .select("id, charges_total")
    .eq("shipment_id", shipmentId)
    .eq("status", "confirmed")
    .maybeSingle()
  if (duty.error) throw new Error(duty.error.message)
  if (!duty.data) return null
  const lines = await supabase.from("shipment_duty_lines").select("shipment_line_id, total_charges").eq("duty_id", duty.data.id)
  if (lines.error) throw new Error(lines.error.message)
  return {
    total: Number(duty.data.charges_total),
    lines: Object.fromEntries((lines.data ?? []).map((line) => [line.shipment_line_id, Number(line.total_charges)])),
  }
}

export async function loadBusinessRole(supabase: FlowClient, businessId: string) {
  const user = await supabase.auth.getUser()
  const userId = user.data.user?.id
  if (!userId) return null
  const member = await supabase
    .from("business_members")
    .select("role_key")
    .eq("business_id", businessId)
    .eq("user_id", userId)
    .maybeSingle()
  return member.data?.role_key ?? null
}

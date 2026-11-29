export function paymentModeLabel(mode: string): string {
  return ({cash:'Cash',upi:'UPI',fleet_card:'Fleet Card',bank_card:'Bank Card',bank_transfer:'Bank Transfer',others:'Others'} as Record<string,string>)[mode] ?? mode;
}

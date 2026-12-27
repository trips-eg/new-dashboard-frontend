/**
 * Who the server holds to one company (IsPartnerAsync, 27 Dec 2026): a vendor's role, or any account with a company
 * whatever its role is called (the «scaner» role), except a built-in Trips admin's.
 */
export function isPartnerAccount(roles: string[], companyId: number | string | null | undefined): boolean {
  if (roles.some((r) => r.startsWith('Vendor.'))) return true;
  return Number(companyId ?? 0) > 0 && !roles.some((r) => r.startsWith('Admin.'));
}

/** A partner's account that only scans: no bookings and no wallet to see. The server refuses it the company's money. */
export function isGateAccount(partner: boolean, permissions: string[]): boolean {
  const can = (p: string) => permissions.includes(`Permissions.${p}`);
  return partner && can('Scanner.View') && !can('Booking.View') && !can('CompanyWallet.View');
}

// Domain Value Object encapsulating synthetic fallback email addresses for actors without a real email
export class SyntheticEmail {
  public readonly value: string;

  private constructor(value: string) {
    this.value = value;
  }

  public static forCustomerPhone(phoneDigits: string, domain: string): SyntheticEmail {
    const cleanDigits = phoneDigits.replace(/[^0-9]/g, '');
    return new SyntheticEmail(`${cleanDigits}@phone.${domain}`);
  }

  public static forBrandOwner(
    explicitEmail: string | undefined,
    username: string | undefined,
    ownerStaffId: string,
    domain: string,
  ): SyntheticEmail {
    if (explicitEmail?.trim()) return new SyntheticEmail(explicitEmail.trim());
    const localPart = username?.trim() || ownerStaffId.slice(0, 8);
    return new SyntheticEmail(`${localPart}@owner.${domain}`);
  }

  public static forStaffActor(
    explicitEmail: string | null | undefined,
    username: string | null | undefined,
    staffId: string,
    domain: string,
  ): SyntheticEmail {
    if (explicitEmail?.trim()) return new SyntheticEmail(explicitEmail.trim());
    const localPart = username?.trim() || staffId.slice(0, 8);
    return new SyntheticEmail(`${localPart}@staff.${domain}`);
  }

  public static forBranchStaff(
    explicitEmail: string | null | undefined,
    username: string | null | undefined,
    staffId: string,
    brandHandle: string,
    domain: string,
  ): SyntheticEmail {
    if (explicitEmail?.trim()) return new SyntheticEmail(explicitEmail.trim());
    const localPart = username?.trim() || staffId.slice(0, 8);
    return new SyntheticEmail(`${localPart}@${brandHandle}.staff.${domain}`);
  }

  public toString(): string {
    return this.value;
  }
}

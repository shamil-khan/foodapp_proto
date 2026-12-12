export interface DevicePairingOtpPayload {
  readonly brandId: string;
  readonly brandHandle: string;
  readonly branchName: string;
  readonly terminalLabel: string;
  readonly recipientName: string;
  readonly recipientPhone: string | null;
  readonly recipientEmail: string | null;
  readonly otpCode: string;
  readonly expiresInMinutes: number;
}

export interface DevicePairingOtpPort {
  sendPairingOtp(payload: DevicePairingOtpPayload): Promise<{
    readonly maskedDestination: string;
    readonly devOtpPreview?: string;
  }>;
}

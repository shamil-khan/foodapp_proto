import type {
  DevicePairingOtpPayload,
  DevicePairingOtpPort,
} from '@/iam/application/device-pairing-port';
import { AppLogger } from '@/logger';

function maskPhone(phone: string): string {
  const digits = phone.replace(/[^0-9+]/g, '');
  if (digits.length <= 4) return '****';
  return `${digits.slice(0, 3)}****${digits.slice(-2)}`;
}

function maskEmail(email: string): string {
  const [local, domain] = email.split('@');
  if (!local || !domain) return '***@***';
  const visible = local.slice(0, 2);
  return `${visible}***@${domain}`;
}

export class FakeDevDevicePairingOtpAdapter implements DevicePairingOtpPort {
  private readonly log = new AppLogger('device-pairing-otp');

  async sendPairingOtp(payload: DevicePairingOtpPayload): Promise<{
    readonly maskedDestination: string;
    readonly devOtpPreview?: string;
  }> {
    const maskedDestination = payload.recipientPhone
      ? maskPhone(payload.recipientPhone)
      : payload.recipientEmail
        ? maskEmail(payload.recipientEmail)
        : 'registered-manager-contact';

    this.log
      .info`[DEV OTP] Brand=${payload.brandHandle} Branch="${payload.branchName}" Terminal="${payload.terminalLabel}" Recipient="${payload.recipientName}" (${maskedDestination}) OTP=${payload.otpCode} (expires in ${payload.expiresInMinutes}m)`;

    const isProd = process.env.NODE_ENV === 'production';
    return {
      maskedDestination,
      devOtpPreview: isProd ? undefined : payload.otpCode,
    };
  }
}

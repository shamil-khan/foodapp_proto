// Outbound contract for credential hashing, verification, and random secret/OTP generation
export interface CredentialCrypto {
  generatePairingCode(): string;
  generateDeviceCode(): string;
  generateDeviceSecretToken(): string;
  hashDeviceSecretToken(rawToken: string): string;
  generateSixDigitOtp(): string;
  generateOtpSalt(): string;
  hashOtpCode(otp: string, salt: string): string;
  verifyOtpCode(otp: string, salt: string, expectedHash: string): boolean;
  hashNumericPin(plainPin: string): string;
  verifyNumericPin(plainPin: string, storedHash: string | null): boolean;
  hashStaffPassword(plainPassword: string): string;
  verifyStaffPasswordHash(plainPassword: string, storedHash: string | null): boolean;
}

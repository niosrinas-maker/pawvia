import type { OtpProvider, SendOtpInput, SendOtpResult } from "@/lib/otp/types";

export class MockOtpProvider implements OtpProvider {
  readonly name = "mock" as const;

  async sendOtp(input: SendOtpInput): Promise<SendOtpResult> {
    return {
      sent: true,
      provider: "mock",
      devHintCode: process.env.NODE_ENV === "production" ? undefined : input.code,
    };
  }
}

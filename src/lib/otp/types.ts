export type OtpChannel = "whatsapp" | "sms" | "mock";

export interface SendOtpInput {
  phone: string;
  code: string;
  locale: string;
  channel?: OtpChannel;
}

export interface SendOtpResult {
  sent: boolean;
  provider: "mock" | "whatsapp" | "sms";
  devHintCode?: string;
}

export interface OtpProvider {
  readonly name: "mock" | "whatsapp" | "sms";
  sendOtp(input: SendOtpInput): Promise<SendOtpResult>;
}

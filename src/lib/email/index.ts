export interface OrderConfirmationEmailPayload {
  orderNumber: string;
  toEmail: string;
  customerName: string;
  totalKwd: number;
  locale: string;
}

export interface TransactionalEmailService {
  sendOrderConfirmation(payload: OrderConfirmationEmailPayload): Promise<void>;
}

/**
 * Placeholder transactional email service (no external email provider wired yet).
 * Replace with Resend/Postmark/SES adapter when ready for production notifications.
 */
class NoopTransactionalEmailService implements TransactionalEmailService {
  async sendOrderConfirmation(payload: OrderConfirmationEmailPayload): Promise<void> {
    void payload;
  }
}

export const transactionalEmailService: TransactionalEmailService =
  new NoopTransactionalEmailService();

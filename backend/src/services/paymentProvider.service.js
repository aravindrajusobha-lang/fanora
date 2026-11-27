const crypto = require('crypto');
const env = require('../config/env');
const AppError = require('../utils/AppError');

/**
 * Base Abstract Payment Provider
 */
class PaymentProvider {
  async createCheckoutSession(params) {
    throw new Error('createCheckoutSession() must be implemented');
  }

  async createPaymentIntent(params) {
    throw new Error('createPaymentIntent() must be implemented');
  }

  verifyWebhookSignature(rawBody, signature, secret) {
    throw new Error('verifyWebhookSignature() must be implemented');
  }

  async cancelSubscription(gatewaySubscriptionId) {
    throw new Error('cancelSubscription() must be implemented');
  }
}

/**
 * Sandbox / Mock Payment Provider for automated testing and simulated transactions
 */
class SandboxPaymentProvider extends PaymentProvider {
  constructor(secret = env.WEBHOOK_SECRET) {
    super();
    this.name = 'sandbox';
    this.secret = secret;
  }

  /**
   * Create a simulated payment intent for direct tipping
   */
  async createPaymentIntent({ amount, currency = 'USD', metadata = {} }) {
    const paymentIntentId = `pi_sandbox_${crypto.randomBytes(12).toString('hex')}`;
    const clientSecret = `${paymentIntentId}_secret_${crypto.randomBytes(8).toString('hex')}`;

    return {
      paymentIntentId,
      clientSecret,
      gateway: 'sandbox',
      amount,
      currency,
      metadata,
    };
  }

  /**
   * Create a simulated checkout session
   */
  async createCheckoutSession({ subscription, tier, fan, creator }) {
    const sessionId = `cs_sandbox_${crypto.randomBytes(12).toString('hex')}`;
    const checkoutUrl = `https://checkout.sandbox.fanora.io/pay/${sessionId}`;

    return {
      sessionId,
      checkoutUrl,
      gateway: 'sandbox',
      subscriptionId: subscription._id,
      amount: tier.priceAmount,
      currency: tier.currency,
    };
  }

  /**
   * Verify HMAC-SHA256 webhook signature
   * Supports both direct hex digest and Stripe-style 't=...,v1=...' headers
   */
  verifyWebhookSignature(rawBody, signature, secret = this.secret) {
    if (!signature) {
      throw new AppError('Missing webhook signature header', 400);
    }
    if (!rawBody) {
      throw new AppError('Raw request body is required for signature verification', 400);
    }

    let signatureToVerify = signature;
    let payloadToHash = rawBody;

    // Support Stripe-style "t=12345,v1=abcde" headers if passed
    if (signature.includes('t=') && signature.includes('v1=')) {
      const parts = signature.split(',');
      const timestampPart = parts.find((p) => p.startsWith('t='));
      const sigPart = parts.find((p) => p.startsWith('v1='));
      if (timestampPart && sigPart) {
        const timestamp = timestampPart.split('=')[1];
        signatureToVerify = sigPart.split('=')[1];
        payloadToHash = `${timestamp}.${rawBody.toString('utf8')}`;
      }
    }

    const expectedSignature = crypto
      .createHmac('sha256', secret)
      .update(payloadToHash)
      .digest('hex');

    const expectedBuffer = Buffer.from(expectedSignature, 'utf8');
    const actualBuffer = Buffer.from(signatureToVerify, 'utf8');

    if (
      expectedBuffer.length !== actualBuffer.length ||
      !crypto.timingSafeEqual(expectedBuffer, actualBuffer)
    ) {
      throw new AppError('Invalid webhook signature', 400);
    }

    return true;
  }

  /**
   * Helper utility to generate signatures for testing or external webhooks
   */
  generateSignature(payload, secret = this.secret) {
    const raw = typeof payload === 'string' ? payload : JSON.stringify(payload);
    return crypto.createHmac('sha256', secret).update(raw).digest('hex');
  }

  async cancelSubscription(gatewaySubscriptionId) {
    return true;
  }
}

/**
 * Stripe Test-Mode Provider (Prepared for Stripe integration)
 */
class StripePaymentProvider extends PaymentProvider {
  constructor() {
    super();
    this.name = 'stripe';
  }

  async createPaymentIntent({ amount, currency = 'USD', metadata = {} }) {
    if (!env.STRIPE_SECRET_KEY) {
      throw new AppError('Stripe secret key is not configured', 500);
    }
    const paymentIntentId = `pi_stripe_${crypto.randomBytes(12).toString('hex')}`;
    const clientSecret = `${paymentIntentId}_secret_${crypto.randomBytes(8).toString('hex')}`;
    return {
      paymentIntentId,
      clientSecret,
      gateway: 'stripe',
      amount,
      currency,
      metadata,
    };
  }

  async createCheckoutSession({ subscription, tier, fan, creator }) {
    if (!env.STRIPE_SECRET_KEY) {
      throw new AppError('Stripe secret key is not configured', 500);
    }
    // Stub prepared for stripe.checkout.sessions.create
    const sessionId = `cs_stripe_${crypto.randomBytes(12).toString('hex')}`;
    return {
      sessionId,
      checkoutUrl: `https://checkout.stripe.com/pay/${sessionId}`,
      gateway: 'stripe',
      subscriptionId: subscription._id,
      amount: tier.priceAmount,
      currency: tier.currency,
    };
  }

  verifyWebhookSignature(rawBody, signature, secret = env.STRIPE_WEBHOOK_SECRET) {
    if (!secret) {
      throw new AppError('Stripe webhook secret is not configured', 500);
    }
    const sandbox = new SandboxPaymentProvider(secret);
    return sandbox.verifyWebhookSignature(rawBody, signature, secret);
  }

  async cancelSubscription(gatewaySubscriptionId) {
    return true;
  }
}

// Select provider based on environment
const provider =
  env.PAYMENT_PROVIDER === 'stripe'
    ? new StripePaymentProvider()
    : new SandboxPaymentProvider();

module.exports = {
  PaymentProvider,
  SandboxPaymentProvider,
  StripePaymentProvider,
  paymentProvider: provider,
};

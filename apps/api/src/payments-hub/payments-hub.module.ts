import { Module } from '@nestjs/common';
import { PaymentsHubController } from './payments-hub.controller';
import { PaymentsHubWebhookController } from './payments-hub-webhook.controller';
import { TerminalRequestsAdminController, TerminalRequestsController } from './terminal-requests.controller';
import { TerminalRequestsService } from './terminal-requests.service';
import { PaymentOrchestrator } from './payment-orchestrator.service';
import { ProviderRegistry } from './provider-registry.service';
import { CredentialStore } from './credential-store.service';
import { AgentService } from './agent.service';
import { AgentAdminController, AgentRuntimeController } from './agent.controller';
import { AdyenConnector } from './connectors/adyen.connector';
import { HelcimConnector } from './connectors/helcim.connector';
import { MockConnector } from './connectors/mock.connector';
import { StripeTerminalConnector } from './connectors/stripe-terminal.connector';
import { SquareTerminalConnector } from './connectors/square-terminal.connector';
import { SumUpConnector } from './connectors/sumup.connector';
import { PaypalConnector } from './connectors/paypal.connector';
import { CloverConnector } from './connectors/clover.connector';
import { CloverDeviceConnector } from './connectors/clover-device.connector';
import { CloverOAuthService } from './clover-oauth.service';
import { CloverOAuthController } from './clover-oauth.controller';
import { HelcimPartnerController } from './helcim-partner.controller';
import { HelcimPartnerService } from './helcim-partner.service';
import { DejavooSpinCloudAdapter } from './adapters/dejavoo-spin-cloud.adapter';
import { UsbTerminalAdapter, BluetoothTerminalAdapter } from './adapters/placeholder.adapters';
import { StripeTerminalAdapter, SquareTerminalAdapter } from './adapters/existing-cloud.adapters';

/**
 * POS Payment Hub (Phase 1). Inert until a salon connects a provider and the
 * PAYMENTS_HUB_ENABLED flag is on, so it cannot affect existing flows.
 */
@Module({
  controllers: [PaymentsHubController, PaymentsHubWebhookController, AgentAdminController, AgentRuntimeController, TerminalRequestsController, TerminalRequestsAdminController, CloverOAuthController, HelcimPartnerController],
  providers: [
    PaymentOrchestrator,
    TerminalRequestsService,
    ProviderRegistry,
    CredentialStore,
    AgentService,
    // Cloud connectors
    HelcimConnector,
    AdyenConnector,
    MockConnector,
    StripeTerminalConnector,
    SquareTerminalConnector,
    SumUpConnector,
    PaypalConnector,
    CloverConnector,
    CloverDeviceConnector,
    CloverOAuthService,
    HelcimPartnerService,
    // Terminal adapters — Dejavoo is the only one enabled in phase 1.
    DejavooSpinCloudAdapter,
    StripeTerminalAdapter,
    SquareTerminalAdapter,
    UsbTerminalAdapter,
    BluetoothTerminalAdapter,
  ],
  exports: [PaymentOrchestrator, CredentialStore],
})
export class PaymentsHubModule {}

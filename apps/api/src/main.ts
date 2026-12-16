// rt428: must run before anything formats a time (Alberta's year-round UTC-6).
import './common/tz-fix';
import { partnerLinkHost } from './google-book/partner-host';
import { timingMiddleware } from './health/request-timing';
import { NestFactory } from '@nestjs/core';
import { ValidationPipe, Logger, RequestMethod } from '@nestjs/common';
import { ConfigService } from '@nestjs/config';
import { NestExpressApplication } from '@nestjs/platform-express';
import { AppModule } from './app.module';
import { VoiceService } from './voice/voice.service';
import { attachVoiceRelay } from './voice/relay-server';

async function bootstrap() {
  // rawBody: true keeps the raw request buffer so Stripe webhook signatures can
  // be verified (req.rawBody). JSON parsing still works for all other routes.
  const app = await NestFactory.create<NestExpressApplication>(AppModule, { rawBody: true });
  const config = app.get(ConfigService);

  // Allow modest image payloads (uploaded logos / service photos travel as a data
  // URL when the salon hasn't set up FTP storage). Default Express limit is ~100kb,
  // which returns 413 "request entity too large" — 6mb is plenty for a small image.
  app.useBodyParser('json', { limit: '6mb' });
  app.useBodyParser('urlencoded', { limit: '6mb', extended: true });

  // Global API prefix: all routes live under /api — except the two that
  // prove this host to Zalo, which have to sit at the root because that is
  // where Zalo looks. See messenger/site-verification.controller.
  app.setGlobalPrefix('api', {
    exclude: [
      { path: '/', method: RequestMethod.GET },
      { path: 'zalo_verifier*', method: RequestMethod.GET },
    ],
  });

  // Fail fast in ANY non-development environment if the JWT signing secret is
  // missing — never silently fall back to the built-in dev secret (that would let
  // anyone forge admin tokens, even if NODE_ENV were mis-set to e.g. "prod").
  if (config.get<string>('NODE_ENV') !== 'development' && !config.get<string>('JWT_SECRET')) {
    throw new Error('JWT_SECRET must be set outside development');
  }

  // rt222: time every request (route pattern only) so /api/health can say which ones are slow.
  app.use(timingMiddleware as never);

  // Baseline security headers (dependency-free equivalent of the headers helmet
  // would set for a JSON API). No CSP/CORP — this API serves JSON to a
  // cross-origin SPA + the WordPress plugin, and CORS already governs readers.
  app.use((_req: any, res: any, next: () => void) => {
    res.setHeader('X-Content-Type-Options', 'nosniff');
    res.setHeader('X-Frame-Options', 'DENY');
    res.setHeader('Referrer-Policy', 'no-referrer');
    res.setHeader('X-DNS-Prefetch-Control', 'off');
    res.setHeader('Cross-Origin-Opener-Policy', 'same-origin');
    if (config.get<string>('NODE_ENV') === 'production') {
      res.setHeader('Strict-Transport-Security', 'max-age=15552000; includeSubDomains');
    }
    next();
  });

  // Validate and strip every incoming request body against its DTO.
  app.useGlobalPipes(
    new ValidationPipe({
      whitelist: true,
      forbidNonWhitelisted: true,
      transform: true,
    }),
  );

  // The website chat widget runs on the salons' OWN sites — any domain — so
  // its public prefix answers every origin. Registered before the app-wide
  // CORS below so it owns the preflight for this one path; nothing under it
  // takes a login, and the visitor id is scoped to a single thread.
  // eslint-disable-next-line @typescript-eslint/no-var-requires
  const cors = require('cors') as (o: Record<string, unknown>) => (req: any, res: any, next: () => void) => void;
  app.use('/api/public/chat', cors({ origin: true, credentials: false, methods: ['GET', 'POST', 'OPTIONS'], maxAge: 600 }));

  // CORS limited to the configured frontend origins (default http://localhost:3005)
  const corsOrigins = (config.get<string>('CORS_ORIGINS') ?? 'http://localhost:3005')
    .split(',')
    .map((origin) => origin.trim());
  // The Google partner host serves the same booking pages (google-book/partner-host).
  const partnerOrigin = partnerLinkHost(process.env);
  if (partnerOrigin && !corsOrigins.includes(partnerOrigin)) corsOrigins.push(partnerOrigin);
  // maxAge: the browser remembers the preflight answer for a day. Without
  // it every authenticated call — GETs included, since the client sends
  // Authorization — was two round trips: an OPTIONS the browser forgot after
  // five seconds, then the real request. Half the requests on every salon
  // screen were preflights.
  app.enableCors({ origin: corsOrigins, credentials: true, maxAge: 86_400 });

  // Backend API listens on port 8005 (frontend dashboard uses 3005)
  const port = Number(config.get<string>('PORT') ?? 8005);
  // Bind every interface explicitly.
  //
  // Without a host, Node picks a default that varies with the platform's IPv6
  // setup, and a host whose probe arrives over the interface we did not bind
  // sees a connection that never answers — which is reported as a health-check
  // timeout, not as a refusal, so it reads like a slow app rather than a
  // missing listener. One argument removes the whole class of doubt.
  await app.listen(port, '0.0.0.0');

  // The streaming AI hotline (Twilio ConversationRelay) talks over a
  // WebSocket on this same server. Inert unless VOICE_RELAY_NUMBERS is set.
  attachVoiceRelay(app.getHttpServer(), app.get(VoiceService));

  Logger.log(`Lumio Booking API is running on http://localhost:${port}/api`, 'Bootstrap');
}

bootstrap();

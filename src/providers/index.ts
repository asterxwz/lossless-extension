
import type { Config } from '../config.js';
import type { QobuzProvider } from '../types.js';
import { StubQobuzProvider } from './stub.js';
import { HttpQobuzProvider } from './http.js';
import { QobuzDlProvider } from './qobuzdl.js';
import { LastBabeProvider } from './lastbabe.js';
import { createRacingProvider } from './racing.js';
import { MonochromeProvider } from './monochrome.js';
import { RemoteAddonProvider } from './remote-addon.js';
import { InstableProvider } from './instable.js';
import { InternetArchiveProvider } from './internetarchive.js';
import { CircuitBreakerProvider, DEFAULT_BREAKER, type BreakerOptions } from './breaker.js';

export type IsolatedSource =
  | 'qobuzdl'
  | 'lastbabe'
  | 'monochrome'
  | 'deezer'
  | 'eljohnzc'
  | 'instable'
  | 'internetarchive';

export function createProvider(config: Config): QobuzProvider {
  if (config.provider === 'qobuzdl') {
    return new QobuzDlProvider(config);
  }

  if (config.provider === 'multi') {
    return createRacingProvider(
      guarded(config, 'qobuzdl', new QobuzDlProvider(config)),
      guarded(config, 'lastbabe', new LastBabeProvider(config)),
      guarded(config, 'monochrome', new MonochromeProvider(config)),
      undefined,
      undefined,
      undefined,
      guarded(config, 'internetarchive', new InternetArchiveProvider()),
    );
  }

  if (config.provider === 'http') {
    return new HttpQobuzProvider(config);
  }

  return new StubQobuzProvider();
}

const breakers = new WeakMap<Config, Map<string, CircuitBreakerProvider>>();

const BREAKER_OPTIONS: Record<string, BreakerOptions> = {
  monochrome: {
    threshold: 3,
    cooldownMs: 30 * 1000,
    maxCooldownMs: 2 * 60 * 1000,
  },
};

function guarded(
  config: Config,
  name: string,
  provider: QobuzProvider,
): QobuzProvider {
  let forConfig = breakers.get(config);

  if (!forConfig) {
    forConfig = new Map();
    breakers.set(config, forConfig);
  }

  let breaker = forConfig.get(name);

  if (!breaker) {
    breaker = new CircuitBreakerProvider(
      name,
      provider,
      BREAKER_OPTIONS[name] ?? DEFAULT_BREAKER,
    );

    forConfig.set(name, breaker);
  }

  return breaker;
}

export function createSourceProvider(
  config: Config,
  source: IsolatedSource,
): QobuzProvider {
  return guarded(config, source, createUnguardedSource(config, source));
}

function createUnguardedSource(
  config: Config,
  source: IsolatedSource,
): QobuzProvider {
  if (source === 'qobuzdl') {
    return new QobuzDlProvider({
      ...config,
      apiBaseUrl:
        config.apiBaseUrl ?? 'https://qobuz-dll.foreyou.workers.dev',
    });
  }

  if (source === 'lastbabe') {
    return new LastBabeProvider(config);
  }

  if (source === 'monochrome') {
    return new MonochromeProvider(config);
  }

  if (source === 'deezer') {
    return new RemoteAddonProvider(config);
  }

  if (source === 'eljohnzc') {
    return new RemoteAddonProvider(config, config.eljohnzcBaseUrl);
  }

  if (source === 'instable') {
    return new InstableProvider(config);
  }

  if (source === 'internetarchive') {
    return new InternetArchiveProvider();
  }

  throw new Error(`Unknown provider: ${source}`);
}

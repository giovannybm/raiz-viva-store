import Pyroscope from '@pyroscope/nodejs';
import { Logger } from '@nestjs/common';

export interface PyroscopeRuntimeConfig {
  readonly serverAddress?: string;
  readonly appName?: string;
  readonly basicAuthUser?: string;
  readonly basicAuthPassword?: string;
  readonly env?: string;
}

export function initPyroscope(
  config: PyroscopeRuntimeConfig = {
    serverAddress: process.env.PYROSCOPE_SERVER_ADDRESS,
    appName: process.env.PYROSCOPE_APP_NAME,
    basicAuthUser: process.env.PYROSCOPE_BASIC_AUTH_USER,
    basicAuthPassword: process.env.PYROSCOPE_BASIC_AUTH_PASSWORD,
    env: process.env.NODE_ENV,
  },
  sdk: Pick<typeof Pyroscope, 'init' | 'start'> = Pyroscope,
): boolean {
  const serverAddress = config.serverAddress?.trim();
  if (!serverAddress) {
    return false;
  }

  sdk.init({
    serverAddress,
    appName: config.appName?.trim() || 'raiz-viva-backend',
    ...(config.basicAuthUser ? { basicAuthUser: config.basicAuthUser } : {}),
    ...(config.basicAuthPassword ? { basicAuthPassword: config.basicAuthPassword } : {}),
    tags: {
      env: config.env?.trim() || 'development',
      service: 'raiz-viva-backend',
    },
  });
  sdk.start();
  Logger.log(`Pyroscope continuous profiling enabled (${serverAddress})`, 'Observability');
  return true;
}

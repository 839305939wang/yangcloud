/** Remote-ingress posture shared by auth, security headers and health diagnostics. */
export type RegistrationMode = 'open' | 'closed' | 'invalid';

export type RemoteAccessPosture = {
  registrationMode: RegistrationMode;
  registrationEnabled: boolean;
  secureCookies: boolean;
  hsts: boolean;
  valid: boolean;
};

/** Unknown registration values fail closed rather than silently reopening registration. */
export function remoteAccessPosture(env: NodeJS.ProcessEnv = process.env): RemoteAccessPosture {
  const raw = String(env.YANGCLOUD_REGISTRATION ?? 'open').trim().toLowerCase();
  const registrationMode: RegistrationMode = raw === 'open' ? 'open' : raw === 'closed' ? 'closed' : 'invalid';
  return {
    registrationMode,
    registrationEnabled: registrationMode === 'open',
    secureCookies: env.YANGCLOUD_COOKIE_SECURE === '1',
    hsts: env.YANGCLOUD_PUBLIC_HTTPS === '1',
    valid: registrationMode !== 'invalid',
  };
}

/** Keep this additive and non-secret: operators need to verify the live process posture. */
export function publicRemoteAccessSummary(env: NodeJS.ProcessEnv = process.env): {
  registration: RegistrationMode;
  registration_enabled: boolean;
  secure_cookies: boolean;
  hsts: boolean;
  valid: boolean;
} {
  const p = remoteAccessPosture(env);
  return {
    registration: p.registrationMode,
    registration_enabled: p.registrationEnabled,
    secure_cookies: p.secureCookies,
    hsts: p.hsts,
    valid: p.valid,
  };
}

/**
 * Big Account — Type Definitions
 * In conformità con la specifica di identità e accesso dell'ecosistema Big.
 */

export interface UserProfile {
  id: string; // ID soggetto casuale e stabile, non derivato da email o nome
  firstName: string;
  lastName: string;
  email: string;
  isEmailVerified: boolean;
  isEmailPrivate?: boolean;
  birthDate: string; // ISO date YYYY-MM-DD
  gender: string;
  avatarUrl?: string;
  vaultState?: 'unlocked' | 'needs_password_or_recovery' | 'needs_setup';
  createdAt: string;
  updatedAt: string;
}

export interface ProductGrant {
  id: string;
  clientId: string;
  name: string;
  iconType: 'search' | 'lens' | 'meteo' | 'chat' | 'kitt' | 'translate' | 'school' | 'custom';
  logoUrl?: string;
  status: 'authorized' | 'revoked' | 'pending' | 'not_connected';
  globalStatus?: 'authorized' | 'revoked';
  authorizedDeviceIds?: string[];
  revokedDeviceIds?: string[];
  scopes: string[]; // e.g. ['openid', 'profile', 'email']
  authorizedAt?: string;
  lastUsedAt?: string;
  settingsUrl?: string;
  isPlannedOnly?: boolean;
}

export interface DeviceSession {
  id: string;
  deviceName: string;
  isCustomName?: boolean;
  deviceType: 'desktop' | 'mobile' | 'tablet' | 'browser';
  browser: string;
  operatingSystem: string;
  ipAddressMasked: string;
  isCurrentDevice: boolean;
  lastActiveAt: string; // ISO timestamp
  sessionStatus: 'active' | 'expired' | 'revoked';
}

export interface PasskeyCredential {
  id: string;
  name: string;
  createdAt: string;
  lastUsedAt?: string;
  credentialId: string;
  publicKeyAlgorithm: string;
  publicKeySpki?: string;
  transports?: string[];
  aaguid?: string;
}

export interface SecurityQuestion {
  questionId: string;
  questionText: string;
  answerHash: string; // Mai in chiaro!
  salt?: string;
  configuredAt: string;
}

export interface DeletionSchedule {
  scheduledAt: string;
  effectiveAt: string; // +12h
  status: 'pending_12h' | 'cancelled' | 'executed';
  notifiedServices: {
    serviceName: string;
    clientId: string;
    status: 'pending' | 'acknowledged' | 'offline';
    confirmedAt?: string;
  }[];
}

export interface LocalDeviceAccount {
  id: string;
  email: string;
  displayName: string;
  avatarUrl?: string;
  lastActiveAt: string;
  isCurrentSessionExpired: boolean;
}

export type BigConnectScope = 'openid' | 'profile' | 'email';

export interface BigEcosystemApp {
  clientId: string;
  ownerId?: string;
  name: string;
  description: string;
  homepageUrl: string;
  redirectUri: string;
  logoUrl?: string;
  iconType: ProductGrant['iconType'];
  allowedScopes: BigConnectScope[];
  createdAt?: string;
  updatedAt?: string;
}

export interface BigConnectAuthRequest {
  clientId: string;
  redirectUri: string;
  scopes: BigConnectScope[];
  state: string;
  displayMode: 'redirect' | 'popup';
}

export interface BigConnectLogoutRequest {
  clientId: string;
  redirectUri: string;
  deviceId?: string;
  sessionId?: string;
  state: string;
}

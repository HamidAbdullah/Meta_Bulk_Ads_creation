export interface FacebookOAuthDebugResponse {
  firebaseConfigured: boolean;
  facebookProviderEnabled: boolean;
  facebookAppIdPresent: boolean;
  facebookAppId: string | null;
  firebaseProjectId: string;
  callbackUrl: string;
  /** Scopes sent during Firebase Facebook popup (login) */
  requestedScopes: string[];
  /** Marketing API scopes for future use — not sent during Firebase login */
  futureMarketingScopes: string[];
  authorizedDomains: string[];
  metaAppDomainsRequired: string[];
  frontendUrl: string;
  oauthReady: boolean;
  issues: string[];
  warnings: string[];
  checklist: {
    metaAppIdInEnv: boolean;
    metaAppSecretInEnv: boolean;
    firebaseRedirectUriInMeta: boolean;
    webOAuthLoginEnabled: boolean;
    localhostInAppDomains: boolean;
    localhostInFirebaseAuthorizedDomains: boolean;
  };
  flow: string;
  mockMeta: boolean;
  nodeEnv: string;
  runtime?: {
    databaseReachable: boolean;
    operatorRoleSeeded: boolean;
    jwtConfigured: boolean;
    tokenEncryptionConfigured: boolean;
    metaAppId: string | null;
    metaAppSecretConfigured: boolean;
    metaAppSecretLength: number | null;
    appSecretProofNote: string;
  };
}

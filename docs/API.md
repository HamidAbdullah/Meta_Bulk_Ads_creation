# REST API Documentation

Base URL: `http://localhost:4000/api/v1`  
Swagger UI: `http://localhost:4000/api/docs`

## Authentication

Application authentication is Facebook-only through Firebase Authentication. Email/password, registration, password reset, and other provider endpoints are intentionally not exposed.

### POST /auth/refresh
```json
{ "refreshToken": "..." }
```

### GET /auth/me
Requires `Authorization: Bearer <token>`

### POST /auth/facebook
Public. Verifies the Firebase ID token belongs to the Facebook provider, verifies the Facebook user token with Meta Graph API, provisions/updates the user by Facebook ID, stores the Meta token encrypted, and returns the app JWT.

```json
{
  "accessToken": "<Facebook user access token>",
  "facebookUserId": "123456789",
  "firebaseIdToken": "<Firebase ID token>",
  "firebaseUid": "<Firebase UID>",
  "name": "Jane Doe",
  "email": "jane@example.com",
  "pictureUrl": "https://..."
}
```

An existing app JWT may be supplied only for an explicit reconnect/link action. New Facebook identities are never merged into an existing account by matching email alone.

**Response:** `{ accessToken, refreshToken, user, connected, facebook }`

### GET /auth/facebook/debug
OAuth diagnostics for Firebase + Meta Facebook Login.

**Response (example):**
```json
{
  "firebaseConfigured": true,
  "facebookProviderEnabled": true,
  "facebookAppIdPresent": true,
  "facebookAppId": "2066738130906082",
  "firebaseProjectId": "meta-bulkads",
  "callbackUrl": "https://meta-bulkads.firebaseapp.com/__/auth/handler",
  "requestedScopes": ["public_profile"],
  "futureMarketingScopes": ["public_profile", "ads_management", "..."],
  "authorizedDomains": ["localhost", "127.0.0.1", "meta-bulkads.firebaseapp.com"],
  "oauthReady": true,
  "issues": []
}
```

---

## Meta Integration

| Method | Endpoint | Permission | Description |
|--------|----------|------------|-------------|
| GET | /meta/status | meta:connect | Connection status |
| GET | /meta/accounts | meta:connect | List connected accounts |
| POST | /meta/accounts/:id/sync-campaigns | meta:connect | Sync campaigns |

---

## Jobs

| Method | Endpoint | Permission | Description |
|--------|----------|------------|-------------|
| POST | /jobs | jobs:write | Create job draft |
| GET | /jobs | jobs:read | List jobs (paginated) |
| GET | /jobs/:id | jobs:read | Job detail + creatives |
| POST | /jobs/:id/cancel | jobs:cancel | Cancel job |
| POST | /jobs/:id/retry | jobs:retry | Retry failed ads |
| GET | /jobs/:id/logs | logs:read | Job logs |

### Create Job Payload
```json
{
  "name": "Spring Campaign Bulk",
  "metaAccountId": "uuid",
  "campaignId": "uuid",
  "adSetId": "uuid",
  "primaryText": "Shop now",
  "headline": "Big Sale",
  "description": "Limited time",
  "cta": "LEARN_MORE",
  "destinationUrl": "https://example.com",
  "publishStatus": "DRAFT"
}
```

---

## Upload

### POST /upload/jobs/:jobId/validate
`multipart/form-data` with field `files` (folder upload via webkitdirectory).

**Response:**
```json
{
  "jobId": "uuid",
  "report": {
    "valid": false,
    "totalCreatives": 150,
    "validCount": 148,
    "invalidCount": 2,
    "creatives": [{ "index": "001", "valid": true, "issues": [] }],
    "issues": [{ "creativeIndex": "015", "code": "MISSING_ASSETS", "message": "..." }]
  }
}
```

### POST /upload/jobs/:jobId/launch
```json
{ "publishStatus": "PUBLISH" }
```

---

## Metrics

### GET /metrics/dashboard
Returns totals, success rate, daily upload charts.

---

## WebSocket

Namespace: `/jobs`  
Auth: `{ token: "<accessToken>" }` in handshake

| Event | Direction | Payload |
|-------|-----------|---------|
| subscribe | Client → Server | jobId |
| progress | Server → Client | JobProgressEvent |

---

## Error Responses

```json
{
  "statusCode": 400,
  "message": "Validation failed - cannot launch",
  "error": "Bad Request"
}
```

| Code | Meaning |
|------|---------|
| 401 | Invalid/expired token |
| 403 | Missing permission |
| 404 | Resource not found |
| 429 | Rate limited |

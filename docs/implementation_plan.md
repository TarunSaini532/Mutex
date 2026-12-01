# Coordinator UI Architecture & Scoped Live Editing

## 1. `rebuildRedisState()` and `applyAdditiveStateDiff()` Call Sites

**`rebuildRedisState()` (Full Bootstrap):**
- Called **only** in `setup.controller.ts` -> `updateDriveStatus` when a drive transitions to `live`.
- **Live->Live Re-trigger Guard Confirmed:** In `updateDriveStatus`, there is an explicit guard block at lines 402-407 that checks `const existingLive = await prisma.drive.findFirst({ where: { driveStatus: 'live' } });`. If the drive is already live, it strictly returns an early `400 Bad Request` with `'Drive is already live.'`. This entirely prevents `flushdb` from ever firing on a redundant `live`->`live` transition.

**`applyAdditiveStateDiff()` (Additive Merge):**
- Called in `setup.controller.ts` -> `syncRounds` (if drive is `live`)
- Called in `setup.controller.ts` -> `syncPanels` (if drive is `live`)
- Called in `setup.controller.ts` -> `bulkImportStudents` (if drive is `live`)

*Note: In each of these additive cases, the diff runs safely alongside active interviews because the `initPanelInRedis` logic and queue pushes only target new resources without touching existing state.*

## 2. Lua Script Field Cross-Check

The shared `initPanelInRedis` function sets:
- `role`, `round`, `status` (initialized to `idle` for new panels).

**Field audit for all 4 Lua scripts:**
- `callNext.lua`: Reads `status` (must be 'idle'), reads `role`, reads `round`. Writes `status` ('busy') and `currentStudentId`.
- `manualOverride.lua`: Reads `status` (must be 'idle'). Writes `status` ('busy') and `currentStudentId`.
- `togglePause.lua`: Reads `status`. If 'busy', it bails. Otherwise, it checks if `status == 'paused'`, and toggles it between `idle` and `paused`. It does not rely on any extraneous `paused` boolean field.
- `recordResultCascade.lua`: Reads `currentStudentId`. (It does not read `status` directly because it checks if `currentStudentId` matches the expected student—if the panel is idle, `currentStudentId` is nil, so it correctly bails). Writes `status` ('idle') and deletes `currentStudentId`.

**Conclusion:** There are no extraneous fields like `paused` read or written by the Lua scripts. The three fields initialized perfectly cover the entire read surface for all four scripts on idle/new panels.

## 3. `middleware.ts` with Real JWT Verification & Dual Credential Setup

We will add `jose` to the Next.js frontend to securely verify the JWT signature and expiration on the Edge runtime.

**JWT_SECRET Hard-Fail Correction:**
Both the backend `auth.controller.ts` and the frontend `middleware.ts` will be updated to throw a fatal error if `JWT_SECRET` is missing. We will absolutely not silently default to `'supersecret'` in a security-critical path.

**XSS Framing & Dual Credential Design:**
To clarify: the implementation of the `httpOnly` cookie does *not* eliminate XSS exposure for the application as a whole. The JSON body in the login response still returns the raw token, which the frontend continues to store in `localStorage` to attach to `Authorization: Bearer` headers for actual API calls. The new `httpOnly` cookie exists *strictly* as a parallel, defense-in-depth credential used exclusively by the Next.js Edge middleware to perform page-level gating.

### `frontend/src/middleware.ts`
```typescript
import { NextResponse } from 'next/server';
import type { NextRequest } from 'next/server';
import { jwtVerify } from 'jose';

if (!process.env.JWT_SECRET) {
  throw new Error('FATAL: JWT_SECRET environment variable is missing.');
}
const secret = new TextEncoder().encode(process.env.JWT_SECRET);

export async function middleware(request: NextRequest) {
  const token = request.cookies.get('mutex_token')?.value;
  const { pathname } = request.nextUrl;

  const isProtected = pathname.startsWith('/coordinator') || pathname.startsWith('/spc');

  if (isProtected) {
    if (!token) {
      return NextResponse.redirect(new URL('/staff/login', request.url));
    }
    
    try {
      const { payload } = await jwtVerify(token, secret);
      
      if (pathname.startsWith('/coordinator') && payload.role !== 'coordinator') {
        return NextResponse.redirect(new URL('/staff/login', request.url));
      }
      if (pathname.startsWith('/spc') && payload.role !== 'spc') {
        return NextResponse.redirect(new URL('/staff/login', request.url));
      }
    } catch (e) {
      const response = NextResponse.redirect(new URL('/staff/login', request.url));
      response.cookies.delete('mutex_token'); 
      return response;
    }
  }

  return NextResponse.next();
}

export const config = {
  matcher: ['/coordinator/:path*', '/spc/:path*'],
};
```

### Backend Cookie Setting (`auth.controller.ts`)
For `loginStaff`, `loginStudent`, and `loginInterviewer`:

```typescript
    if (!process.env.JWT_SECRET) {
      throw new Error('FATAL: JWT_SECRET environment variable is missing.');
    }

    // ... (after jwt.sign)
    res.cookie('mutex_token', token, {
      httpOnly: true,
      secure: process.env.NODE_ENV === 'production',
      sameSite: 'lax',
      maxAge: 30 * 24 * 60 * 60 * 1000 // 30 days
    });
    
    return res.status(200).json({ success: true, token, data: { ... } });
```

## 4. Endpoint Auth Checklist & Guards

Every endpoint in `setup.routes.ts` is protected by `authMiddleware(['coordinator'])` at the router level. Below is the checklist of how the structural blocks apply within each controller function:

- `POST /roles` - **Strictly Blocked** if Drive is `live` or `ended`.
- `PUT /roles/:id` - **Strictly Blocked** if Drive is `live` or `ended`.
- `POST /rounds` - **Permitted Additive**. Calls `applyAdditiveStateDiff` if `live`. Blocked if `ended`.
- `PUT /drives/:driveId/rounds` - **Permitted Additive**. Calls `applyAdditiveStateDiff` if `live`. Server validates no existing rounds are deleted/remapped. Blocked if `ended`.
- `POST /panels` - **Permitted Additive**. Calls `applyAdditiveStateDiff` if `live`. Blocked if `ended`.
- `PUT /drives/:driveId/panels` - **Permitted Additive**. Calls `applyAdditiveStateDiff` if `live`. Server validates no existing panels are deleted/remapped. Blocked if `ended`.
- `POST /students/bulk` - **Permitted Additive**. Calls `applyAdditiveStateDiff` if `live`. Blocked if `ended`.
- `POST /staff` - **Strictly Blocked** if Drive is `live` or `ended` (System-level admin task).
- `POST /interviewers/bulk` - **Permitted Additive**. Blocked if `ended`.

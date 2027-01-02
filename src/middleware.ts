// src/middleware.ts
import { NextRequest, NextResponse } from 'next/server';

export function middleware(req: NextRequest) {
  if (!req.nextUrl.pathname.startsWith('/admin')) return NextResponse.next();

  const session = req.cookies.get('__session')?.value;
  if (!session) {
    return NextResponse.redirect(new URL('/admin/login', req.url));
  }
  // Full verification happens in the admin layout / Server Action,
  // not in middleware — middleware only checks presence.
  return NextResponse.next();
}
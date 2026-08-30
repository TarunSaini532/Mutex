import { NextResponse } from 'next/server';
import type { NextRequest } from 'next/server';
import { jwtVerify } from 'jose';

if (!process.env.JWT_SECRET) {
  throw new Error('FATAL: JWT_SECRET environment variable is missing.');
}
const secret = new TextEncoder().encode(process.env.JWT_SECRET);

export async function proxy(request: NextRequest) {
  console.log('PROXY RUNNING', request.nextUrl.pathname);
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

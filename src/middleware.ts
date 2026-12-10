import { NextResponse, type NextRequest } from "next/server";
import { createServerClient, type CookieOptions } from "@supabase/ssr";
import createMiddleware from "next-intl/middleware";
import { validatePublicEnv } from "./lib/env";
import { routing } from "./i18n/routing";

const intlMiddleware = createMiddleware(routing);

async function handleAdminMiddleware(request: NextRequest): Promise<NextResponse> {
  const pathname = request.nextUrl.pathname;
  const envCheck = validatePublicEnv();
  if (!envCheck.ok || !envCheck.data) {
    if (pathname === "/admin/login") {
      return NextResponse.next();
    }
    return NextResponse.redirect(new URL("/admin/login", request.url));
  }

  let response = NextResponse.next({ request });

  const supabase = createServerClient(
    envCheck.data.NEXT_PUBLIC_SUPABASE_URL,
    envCheck.data.NEXT_PUBLIC_SUPABASE_ANON_KEY,
    {
      cookies: {
        getAll() {
          return request.cookies.getAll();
        },
        setAll(cookiesToSet: Array<{ name: string; value: string; options?: CookieOptions }>) {
          cookiesToSet.forEach(({ name, value }) => {
            request.cookies.set(name, value);
          });
          response = NextResponse.next({ request });
          cookiesToSet.forEach(({ name, value, options }) => {
            response.cookies.set(name, value, options);
          });
        },
      },
    },
  );

  const {
    data: { user },
  } = await supabase.auth.getUser();

  const isAdmin = Boolean(user && user.app_metadata?.role === "admin");

  if (pathname === "/admin/login") {
    if (user && isAdmin) {
      return NextResponse.redirect(new URL("/admin", request.url));
    }
    if (user && !isAdmin) {
      return NextResponse.redirect(new URL("/admin/access-denied", request.url));
    }
    return response;
  }

  if (pathname === "/admin/access-denied") {
    if (!user) {
      return NextResponse.redirect(new URL("/admin/login", request.url));
    }
    if (isAdmin) {
      return NextResponse.redirect(new URL("/admin", request.url));
    }
    return response;
  }

  if (!user) {
    const loginUrl = new URL("/admin/login", request.url);
    loginUrl.searchParams.set("next", pathname);
    return NextResponse.redirect(loginUrl);
  }

  if (!isAdmin) {
    return NextResponse.redirect(new URL("/admin/access-denied", request.url));
  }

  return response;
}

export default async function middleware(request: NextRequest) {
  const pathname = request.nextUrl.pathname;

  if (pathname.startsWith("/admin")) {
    return handleAdminMiddleware(request);
  }

  return intlMiddleware(request);
}

export const config = {
  matcher: ["/((?!api|_next|_vercel|.*\\..*).*)"],
};

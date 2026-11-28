import { ApplicationConfig, inject, provideAppInitializer } from '@angular/core';
import { provideRouter } from '@angular/router';
import { provideHttpClient, withInterceptorsFromDi, HTTP_INTERCEPTORS, withXhr } from '@angular/common/http';

import { routes } from './app.routes';
import { AuthInterceptor } from './services/auth.interceptor';
import { AuthService } from './services/auth.service';

/**
 * Initializer function that attempts to refresh the access token on app startup.
 * This allows users to stay logged in across browser sessions using the refresh token cookie.
 * Uses a short timeout to avoid blocking page load if backend is not responsive.
 */
async function initializeAuth() {
    const authService = inject(AuthService);
    try {
        await authService.refreshAccessToken(3000);
    } catch {
        // Let the page load when no session can be restored.
    }
}

export const appConfig: ApplicationConfig = {
    providers: [
        provideRouter(routes),
        provideHttpClient(withXhr(), withInterceptorsFromDi()),
        {
            provide: HTTP_INTERCEPTORS,
            useClass: AuthInterceptor,
            multi: true,
        },
        provideAppInitializer(initializeAuth),
    ],
};

import { ApplicationInitStatus } from '@angular/core';
import { TestBed } from '@angular/core/testing';
import { describe, expect, it, vi } from 'vitest';
import { appConfig } from './app.config';
import { AuthService } from './services/auth.service';

describe('auth startup', () => {
    it('limits session refresh to three seconds and lets startup finish if it fails', async () => {
        const refreshAccessToken = vi.fn().mockRejectedValue(new Error('No session'));
        TestBed.configureTestingModule({
            providers: [...appConfig.providers, { provide: AuthService, useValue: { refreshAccessToken } }],
        });

        await TestBed.inject(ApplicationInitStatus).donePromise;

        expect(refreshAccessToken).toHaveBeenCalledExactlyOnceWith(3000);
    });
});

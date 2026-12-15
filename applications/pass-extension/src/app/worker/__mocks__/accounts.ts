import type { AccountsService } from '../services/accounts';

/** Leptiq accounts service stand-in for worker context mocks */
export const createAccountsServiceMock = (): AccountsService =>
    ({
        ready: Promise.resolve(),
        init: jest.fn(async () => {}),
        refresh: jest.fn(async () => {}),
        getState: jest.fn(),
        getCurrentServer: jest.fn(() => null),
        getPreservedKeys: jest.fn(() => ['pass::qa']),
        isBridgeSender: jest.fn(() => true),
        getSenderUrl: (sender: any) => sender.tab?.url ?? sender.url,
        onLoginComplete: jest.fn(async () => {}),
        onLogoutComplete: jest.fn(),
    }) as unknown as AccountsService;

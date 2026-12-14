import { MemoryRouter, Route, Switch } from 'react-router-dom';

import { render, screen } from '@testing-library/react';

import { SSO_PATHS } from '@proton/shared/lib/constants';

import { LeptiqInviteOnly } from './LeptiqInviteOnly';

const createNotification = jest.fn();
jest.mock('@proton/app-context/useNotifications', () => ({
    useNotifications: () => ({ createNotification }),
}));

const renderAt = (state?: unknown) =>
    render(
        <MemoryRouter initialEntries={[{ pathname: SSO_PATHS.SIGNUP, state }]}>
            <Switch>
                <Route path={SSO_PATHS.SIGNUP}>
                    <LeptiqInviteOnly>
                        <div>signup form</div>
                    </LeptiqInviteOnly>
                </Route>
                <Route path={SSO_PATHS.LOGIN}>
                    <div>sign in</div>
                </Route>
            </Switch>
        </MemoryRouter>
    );

describe('LeptiqInviteOnly', () => {
    beforeEach(() => createNotification.mockClear());

    it('opens the signup for an invite', () => {
        renderAt({ invite: { selector: 'sel', token: 'tok' } });
        expect(screen.getByText('signup form')).toBeInTheDocument();
        expect(createNotification).not.toHaveBeenCalled();
    });

    it('sends visitors without an invite to sign-in', () => {
        renderAt();
        expect(screen.getByText('sign in')).toBeInTheDocument();
        expect(screen.queryByText('signup form')).not.toBeInTheDocument();
        expect(createNotification).toHaveBeenCalledTimes(1);
    });
});

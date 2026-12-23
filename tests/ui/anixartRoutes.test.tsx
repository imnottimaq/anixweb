import { afterEach, expect, it, vi } from 'vitest';
import { fireEvent, render, screen, waitFor, within } from '@testing-library/react';
import { MemoryRouter } from 'react-router-dom';
import type { ReactElement } from 'react';
import EditAccountScreen from '../../src/pages/EditAccountScreen';
import CommentComponent from '../../src/components/Comment';
import { UserContext } from '../../src/shared/contexts/userContext';
import { SettingsContext } from '../../src/shared/contexts/settingsContext';
import { defaultAppSettings } from '../../src/shared/types/settings';
import { mockComments, mockProfile } from '../e2e/fixtures/mockData';
import { upstreamUrl } from '../helpers/upstreamUrl';

function setup(element: ReactElement) {
    const requests: { url: URL; init: RequestInit }[] = [];
    vi.stubGlobal('fetch', async (input: string, init: RequestInit = {}) => {
        const url = new URL(upstreamUrl(input));
        requests.push({ url, init });
        return Response.json({ code: 0, profile: mockProfile, is_change_available: true, content: [],
            hash: url.pathname.endsWith('/email/change') ? 'test-hash' : undefined });
    });
    render(<MemoryRouter>
        <SettingsContext.Provider value={{ settings: defaultAppSettings, setSettings: vi.fn() }}>
            <UserContext.Provider value={{ userId: 1, userToken: 'test-token', setUserId: vi.fn(), setUserToken: vi.fn() }}>
                {element}
            </UserContext.Provider>
        </SettingsContext.Provider>
    </MemoryRouter>);
    return requests;
}

afterEach(() => vi.unstubAllGlobals());

it.each(['release', 'collection'] as const)('loads %s replies using POST', async variant => {
    const requests = setup(<CommentComponent comment={{ ...mockComments[0], id: 123, reply_count: 1 }} variant={variant} />);
    fireEvent.click(screen.getByText(/1 ответ/));
    await waitFor(() => expect(requests).toHaveLength(1));
    expect(requests[0].url.pathname).toBe(`/${variant}/comment/replies/123/0`);
    expect(requests[0].url.searchParams.get('sort')).toBe('2');
    expect(requests[0].init.method).toBe('POST');
});

it('posts both nickname requests and keeps the new login in the query', async () => {
    const requests = setup(<EditAccountScreen />);
    const input = await screen.findByDisplayValue(mockProfile.login);
    expect(requests.find(r => r.url.pathname.endsWith('/login/info'))?.init.method).toBe('POST');
    fireEvent.change(input, { target: { value: 'new_name' } });
    fireEvent.click(screen.getByRole('button', { name: 'Изменить' }));
    await screen.findByText(/Никнейм изменён/);
    const change = requests.find(r => r.url.pathname.endsWith('/login/change'));
    expect(change?.init.method).toBe('POST');
    expect(change?.url.searchParams.get('login')).toBe('new_name');
});

it('sends email credentials in a form and waits for code verification', async () => {
    const requests = setup(<EditAccountScreen />);
    fireEvent.click(await screen.findByRole('button', { name: 'Изменить email' }));
    const modal = within(await screen.findByRole('dialog'));
    for (const [label, value] of [['Текущий email', 'old@example.org'], ['Новый email', 'new@example.org'], ['Текущий пароль', 'a+b&%']]) {
        fireEvent.change(modal.getByLabelText(label), { target: { value } });
    }
    fireEvent.click(modal.getByText('Отправить код'));
    await modal.findByLabelText('Код из email');
    const { url, init } = requests.at(-1)!;
    expect(url.pathname).toBe('/profile/preference/email/change');
    expect(url.search).toBe('?token=test-token');
    expect(init.method).toBe('POST');
    expect(new Headers(init.headers).get('Api-Version')).toBe('v2');
    expect(Object.fromEntries(init.body as URLSearchParams)).toEqual({
        current_email: 'old@example.org', new_email: 'new@example.org', current_password: 'a+b&%',
    });
    expect(screen.queryByText('Email изменён.')).toBeNull();
    fireEvent.click(modal.getByText('Отправить ещё раз'));
    await waitFor(() => expect(requests.at(-1)?.url.pathname).toBe('/profile/preference/email/resend'));
    expect((requests.at(-1)?.init.body as URLSearchParams).get('hash')).toBe('test-hash');
    fireEvent.change(modal.getByLabelText('Код из email'), { target: { value: '0123' } });
    fireEvent.click(modal.getByText('Изменить email'));
    await screen.findByText('Email изменён.');
    const verify = requests.at(-1)!.url;
    expect(verify.pathname).toBe('/profile/preference/email/verify');
    expect(verify.searchParams.get('hash')).toBe('test-hash');
    expect(verify.searchParams.get('code')).toBe('0123');
});

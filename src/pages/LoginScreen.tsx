import { apiGet, getCorsApiUrl } from '../shared/apiClient';
import { useState } from 'react';
import { Link, Navigate } from 'react-router-dom';
import { useUser } from '../shared/contexts/userContext';
import styles from './LoginScreen.module.css';
import { useTranslation } from '../shared/useTranslation';
import { findProfileByLogin } from '../shared/profileIdentity';
import { saveRoomIdentity } from '../shared/roomParticipant';

export default function LoginScreen() {
    const [username, setUsername] = useState('');
    const [password, setPassword] = useState('');
    const [isLoading, setIsLoading] = useState(false);
    const [error, setError] = useState('');
    const { userToken, setUserToken, setUserId } = useUser();
    const { t } = useTranslation();

    if (userToken !== '') return <Navigate to="/account" replace />;

    return <div className={styles.body}>
        <section className={styles['auth-card']}>
            <h2>{t('auth.loginTitle')}</h2>
            <form className={styles['form-container']} onSubmit={async event => {
                event.preventDefault();
                if (isLoading) return;
                setIsLoading(true);
                setError('');
                try { await handleLogin(username, password, setUserToken, setUserId); }
                catch (requestError) {
                    console.error('Anixart sign-in failed:', requestError instanceof SignInError ? requestError.message : 'Unexpected client error');
                    const key = requestError instanceof SignInError ? requestError.translationKey : 'auth.loginUnavailable';
                    setError(t(key));
                }
                finally { setIsLoading(false); }
            }}>
                <label className={styles.field}><span>{t('auth.username')}</span><input type="text" name="username" autoComplete="username" required value={username} onChange={e => setUsername(e.target.value)} /></label>
                <label className={styles.field}><span>{t('auth.password')}</span><input type="password" name="password" autoComplete="current-password" required value={password} onChange={e => setPassword(e.target.value)} /></label>
                {error && <p className={styles.error} role="alert">{error}</p>}
                <div className={styles.actions}><Link to="/account/recover">{t('auth.forgotPassword')}</Link><Link to="/account/create">{t('auth.register')}</Link></div>
                <button type="submit" disabled={isLoading}>{isLoading ? t('auth.loggingIn') : t('auth.login')}</button>
            </form>
        </section>
    </div>;
}

class SignInError extends Error {
    readonly translationKey: 'auth.loginError' | 'auth.loginUnavailable' | 'auth.loginProfileError'
        | 'auth.loginNetworkError' | 'auth.loginResponseError' | 'auth.loginStorageError';

    constructor(translationKey: SignInError['translationKey'], details: string) {
        super(details);
        this.translationKey = translationKey;
    }
}

type LoginProfile = { id?: number; login?: string; avatar?: string | null };

async function handleLogin(username: string, password: string, setUserToken: (token: string) => void, setUserId: (id: number) => void) {
    const login = username.trim();
    const response = await fetch(getCorsApiUrl('/auth/signIn'), {
        method: 'POST',
        body: new URLSearchParams({ login, password }),
    }).catch(() => {
        throw new SignInError('auth.loginNetworkError', 'Sign-in fetch failed');
    });
    if (!response.ok) throw new SignInError('auth.loginUnavailable', `HTTP ${response.status}`);
    const data = await response.json().catch(() => null) as {
        code?: number; profileToken?: { token?: string }; profile?: LoginProfile;
    } | null;
    if (typeof data?.code !== 'number') {
        throw new SignInError('auth.loginResponseError', `Invalid sign-in response (HTTP ${response.status})`);
    }
    if (data.code === 2) throw new SignInError('auth.loginError', 'API code 2');
    const token = data.profileToken?.token;
    if (data.code !== 0 || typeof token !== 'string' || !token) {
        throw new SignInError('auth.loginUnavailable', `Unexpected sign-in response (API code ${data.code})`);
    }

    let profile = data.profile;
    if (!profile?.id || !profile.login) {
        const account = await apiGet<{ profile?: LoginProfile; id?: number }>('/profile/info', token).catch(() => null);
        profile = account?.profile ?? (account?.id ? { id: account.id, login } : undefined);
    }

    if (!profile?.id || !profile.login) {
        profile = await findProfileByLogin(login).catch(() => null) ?? undefined;
    }
    if (!profile?.id || !profile.login) throw new SignInError('auth.loginProfileError', 'Profile lookup failed');

    try {
        saveRoomIdentity({ id: profile.id, login: profile.login, avatar: profile.avatar ?? null });
        setUserId(profile.id);
        setUserToken(token);
    } catch {
        throw new SignInError('auth.loginStorageError', 'Session storage failed');
    }
}

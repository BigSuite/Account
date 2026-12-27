/**
 * @license
 * SPDX-License-Identifier: Apache-2.0
 */

import React, { useEffect, useRef, useState } from 'react';
import { onAuthStateChanged, signOut, User } from 'firebase/auth';
import { MotionConfig } from 'motion/react';
import { auth } from './firebase';
import {
  cancelCloudDeletion,
  disconnectOtherCloudDevices,
  ensureUserCloudWorkspace,
  finalizeExpiredCloudDeletion,
  isRecentlyAuthenticatedInSession,
  purgeLocalAccountSessionData,
  refreshBigEmailVerification,
  removeAccountFromThisDeviceOnly,
  renameCloudDevice,
  resendBigEmailVerificationWithPassword,
  revokeCloudDevice,
  saveCloudProfile,
  scheduleCloudDeletion,
  subscribeToCloudAccount,
  toggleCloudProductDeviceSession,
  updateCloudProductStatus,
  verifyCloudAuthUserExists,
} from './services/firebaseAccountSync';
import {
  isProductConnectedOnAnyDevice,
  parseBigAuthUrlParams,
  parseBigLogoutUrlParams,
} from './services/bigEcosystemService';
import { isBlindedAuthEmail, maskEmail } from './services/cryptoVault';

import { Header, ThemePreference } from './components/Header';
import { BigHorizontalWordmark } from './components/BigIllustrations';
import { ControlCenterDashboard, ActiveTileMorph } from './components/ControlCenterDashboard';
import { BigAuthorizeScreen } from './components/BigAuthorizeScreen';
import { BigLogoutScreen } from './components/BigLogoutScreen';
import { AdminConnectDashboard } from './components/AdminConnectDashboard';
import { BigUnauthenticatedWelcome } from './components/BigUnauthenticatedWelcome';
import { DeletionBanner } from './components/DeletionBanner';

// Modali con effetto morphing e blur
import { BigAuthModal, BigAuthModalMode } from './components/modals/BigAuthModal';
import { EditProfileModal } from './components/modals/EditProfileModal';
import { ManageProductModal } from './components/modals/ManageProductModal';
import { ChangePasswordModal } from './components/modals/ChangePasswordModal';
import { ManagePasskeysModal } from './components/modals/ManagePasskeysModal';
import { RecoveryQuestionsModal } from './components/modals/RecoveryQuestionsModal';
import { RevokeSessionModal } from './components/modals/RevokeSessionModal';
import { DeleteAccountModal } from './components/modals/DeleteAccountModal';
import { ReauthModal } from './components/modals/ReauthModal';
import { MandatorySecurityModal } from './components/modals/MandatorySecurityModal';
import {
  SecurityOverviewModal,
  DevicesModal,
  EmailVerifiedModal,
  ProductDataModal,
} from './components/modals/ControlCenterSheets';

import {
  BigConnectAuthRequest,
  BigConnectLogoutRequest,
  UserProfile,
  ProductGrant,
  DeviceSession,
  PasskeyCredential,
  SecurityQuestion,
  DeletionSchedule,
} from './types/account';

const THEME_STORAGE_KEY = 'big_theme_preference_v1';

const EMPTY_USER_PROFILE: UserProfile = {
  id: '',
  firstName: 'Utente',
  lastName: 'Big',
  email: '',
  isEmailVerified: false,
  birthDate: '2000-01-01',
  gender: 'Preferisco non specificare',
  createdAt: '',
  updatedAt: '',
};

function isInitialAdminRoute(): boolean {
  if (typeof window === 'undefined') return false;
  const search = new URLSearchParams(window.location.search);
  return search.get('admin') === '1' || window.location.hash.startsWith('#/admin');
}

export default function App() {
  // Tema: Chiara, Scura o Segui dispositivo
  const [themePreference, setThemePreference] = useState<ThemePreference>(() => {
    try {
      const saved = localStorage.getItem(THEME_STORAGE_KEY) as ThemePreference | null;
      if (saved === 'light' || saved === 'dark' || saved === 'system') return saved;
    } catch {
      // Ignore storage error
    }
    return 'system';
  });

  useEffect(() => {
    const mediaQuery = window.matchMedia('(prefers-color-scheme: dark)');

    const applyTheme = () => {
      const shouldBeDark =
        themePreference === 'dark' || (themePreference === 'system' && mediaQuery.matches);
      document.documentElement.classList.toggle('dark', shouldBeDark);
    };

    applyTheme();
    try {
      localStorage.setItem(THEME_STORAGE_KEY, themePreference);
    } catch {
      // Ignore storage error
    }

    mediaQuery.addEventListener('change', applyTheme);
    return () => mediaQuery.removeEventListener('change', applyTheme);
  }, [themePreference]);

  // Stato utente Firebase autenticato su questo dispositivo
  const [cloudUser, setCloudUser] = useState<User | null>(null);
  const [authReady, setAuthReady] = useState(false);

  // Area admin segreta
  const [isAdminRoute, setIsAdminRoute] = useState<boolean>(() => isInitialAdminRoute());

  // Stato dati identità (decifrati localmente dall'account autenticato su Firestore)
  const [user, setUser] = useState<UserProfile>(EMPTY_USER_PROFILE);
  const [products, setProducts] = useState<ProductGrant[]>([]);
  const [sessions, setSessions] = useState<DeviceSession[]>([]);
  const [passkeys, setPasskeys] = useState<PasskeyCredential[]>([]);
  const [questions, setQuestions] = useState<SecurityQuestion[]>([]);
  const [passkeysLoaded, setPasskeysLoaded] = useState(false);
  const [questionsLoaded, setQuestionsLoaded] = useState(false);
  const [deletionSchedule, setDeletionSchedule] = useState<DeletionSchedule | null>(null);
  const [isLocked, setIsLocked] = useState<boolean>(false);

  // Richiesta Big Connect esterna (?big_auth=authorize oppure ?big_auth=logout)
  const [authorizeRequest, setAuthorizeRequest] = useState<BigConnectAuthRequest | null>(() =>
    parseBigAuthUrlParams()
  );
  const [logoutRequest, setLogoutRequest] = useState<BigConnectLogoutRequest | null>(() =>
    parseBigLogoutUrlParams()
  );

  // Stati modali principali e fogli Control Center
  const [isAuthModalOpen, setIsAuthModalOpen] = useState(false);
  const [authModalMode, setAuthModalMode] = useState<BigAuthModalMode>('login');
  const [isPasswordRecoveryFlowActive, setIsPasswordRecoveryFlowActive] = useState(false);
  const [isEditProfileOpen, setIsEditProfileOpen] = useState(false);
  const [isSecuritySheetOpen, setIsSecuritySheetOpen] = useState(false);
  const [isDevicesSheetOpen, setIsDevicesSheetOpen] = useState(false);
  const [isEmailSheetOpen, setIsEmailSheetOpen] = useState(false);
  const [isProductDataSheetOpen, setIsProductDataSheetOpen] = useState(false);
  const [managedProduct, setManagedProduct] = useState<ProductGrant | null>(null);
  const [isChangePasswordOpen, setIsChangePasswordOpen] = useState(false);
  const [isManagePasskeysOpen, setIsManagePasskeysOpen] = useState(false);
  const [isRecoveryQuestionsOpen, setIsRecoveryQuestionsOpen] = useState(false);
  const [revokingSession, setRevokingSession] = useState<DeviceSession | null>(null);
  const [isDisconnectAllOpen, setIsDisconnectAllOpen] = useState(false);
  const [isDeleteModalOpen, setIsDeleteModalOpen] = useState(false);
  const [toastMessage, setToastMessage] = useState<string | null>(null);

  const showToast = (msg: string) => {
    setToastMessage(msg);
    setTimeout(() => setToastMessage(null), 3800);
  };

  const openAuthModal = (mode: BigAuthModalMode) => {
    setAuthModalMode(mode);
    setIsAuthModalOpen(true);
  };

  const deletionExecutionRef = useRef<string | null>(null);

  // Ascolto reale stato Firebase Auth & sottoscrizione isolata Firestore
  useEffect(() => {
    let isEffectActive = true;
    let activeAuthGeneration = 0;
    let unsubCloud: (() => void) | null = null;

    const resetSignedOutUi = () => {
      setUser(EMPTY_USER_PROFILE);
      setProducts([]);
      setSessions([]);
      setPasskeys([]);
      setQuestions([]);
      setPasskeysLoaded(false);
      setQuestionsLoaded(false);
      setDeletionSchedule(null);
      setIsLocked(false);
      setIsEditProfileOpen(false);
      setIsSecuritySheetOpen(false);
      setIsDevicesSheetOpen(false);
      setIsEmailSheetOpen(false);
      setIsProductDataSheetOpen(false);
      setManagedProduct(null);
      setIsChangePasswordOpen(false);
      setIsManagePasskeysOpen(false);
      setIsRecoveryQuestionsOpen(false);
      setRevokingSession(null);
      setIsDisconnectAllOpen(false);
      setIsDeleteModalOpen(false);
    };

    const unsubAuth = onAuthStateChanged(auth, async fbUser => {
      const authGen = ++activeAuthGeneration;
      if (unsubCloud) {
        unsubCloud();
        unsubCloud = null;
      }

      if (!fbUser) {
        purgeLocalAccountSessionData();
        setCloudUser(null);
        resetSignedOutUi();
        setAuthReady(true);
        return;
      }

      // Se la sessione arriva dalla cache locale del browser, verifica prima con Firebase Auth
      // che l'account non sia stato eliminato dalla Console prima di mostrare la dashboard.
      if (!isRecentlyAuthenticatedInSession(fbUser.uid)) {
        const stillExistsOnAuth = await verifyCloudAuthUserExists(fbUser, true);
        if (!isEffectActive || authGen !== activeAuthGeneration) return;
        if (!stillExistsOnAuth) {
          purgeLocalAccountSessionData(fbUser.uid);
          await signOut(auth).catch(() => undefined);
          setCloudUser(null);
          resetSignedOutUi();
          setAuthReady(true);
          return;
        }
      }

      const blinded = isBlindedAuthEmail(fbUser.email);
      setUser(prev => ({
        ...prev,
        id: fbUser.uid,
        email: blinded ? prev.email : fbUser.email || prev.email,
        isEmailVerified: blinded ? true : Boolean(fbUser.emailVerified),
        isEmailPrivate: blinded,
      }));

      try {
        const workspaceResult = await ensureUserCloudWorkspace(fbUser);
        if (!isEffectActive || authGen !== activeAuthGeneration) return;

        if (workspaceResult.status === 'revoked_remotely') {
          setCloudUser(null);
          resetSignedOutUi();
          setAuthReady(true);
          showToast('Questo dispositivo è stato disconnesso da remoto.');
          return;
        }
        if (workspaceResult.status === 'deleted_expired') {
          setCloudUser(null);
          resetSignedOutUi();
          setAuthReady(true);
          showToast('Big Account non più presente su Firebase: sessione chiusa.');
          return;
        }

        setCloudUser(fbUser);
        setAuthReady(true);

        unsubCloud = subscribeToCloudAccount(fbUser.uid, {
          onProfile: cloudProfile => setUser(cloudProfile),
          onProducts: cloudProducts => setProducts(cloudProducts),
          onDevices: cloudDevices => setSessions(cloudDevices),
          onCurrentDeviceRevoked: () => {
            signOut(auth).catch(() => undefined);
            showToast('Sessione disconnessa da un altro dispositivo.');
          },
          onAccountDeletedRemotely: () => {
            signOut(auth).catch(() => undefined);
            showToast('Big Account eliminato da Firebase: sessione chiusa.');
          },
          onPasskeys: cloudPasskeys => {
            setPasskeys(cloudPasskeys);
            setPasskeysLoaded(true);
          },
          onRecoveryQuestions: cloudQuestions => {
            setQuestions(cloudQuestions);
            setQuestionsLoaded(true);
          },
          onSecurityMeta: () => {
            // Contatori sincronizzati
          },
          onDeletion: schedule => setDeletionSchedule(schedule),
        });

        if (workspaceResult.status === 'deletion_requires_reauth') {
          setIsLocked(true);
          showToast('Finestra di 12 ore conclusa: conferma la password per completare la rimozione.');
        }
      } catch (err) {
        if (!isEffectActive || authGen !== activeAuthGeneration) return;
        console.error('Errore inizializzazione profilo Firebase:', err);
        setCloudUser(fbUser);
        setAuthReady(true);
        showToast('Connessione al profilo protetto non riuscita.');
      }
    });

    return () => {
      isEffectActive = false;
      activeAuthGeneration++;
      unsubAuth();
      if (unsubCloud) unsubCloud();
    };
  }, []);

  // Verifica al ritorno sulla scheda se l'account è stato eliminato da Firebase Console mentre la dashboard era aperta
  useEffect(() => {
    if (!cloudUser) return;
    let lastCheckedAt = 0;

    const revalidateActiveUser = async () => {
      if (document.visibilityState === 'hidden') return;
      const now = Date.now();
      if (now - lastCheckedAt < 15_000) return;
      lastCheckedAt = now;
      const stillValid = await verifyCloudAuthUserExists(cloudUser, false);
      if (!stillValid) {
        purgeLocalAccountSessionData(cloudUser.uid);
        await signOut(auth).catch(() => undefined);
        showToast('Big Account non più presente su Firebase: sessione chiusa.');
      }
    };

    window.addEventListener('focus', revalidateActiveUser);
    document.addEventListener('visibilitychange', revalidateActiveUser);
    return () => {
      window.removeEventListener('focus', revalidateActiveUser);
      document.removeEventListener('visibilitychange', revalidateActiveUser);
    };
  }, [cloudUser]);

  // Esecuzione automatica reale alla scadenza della finestra di sicurezza di 12 ore
  useEffect(() => {
    if (
      !cloudUser ||
      !deletionSchedule ||
      (deletionSchedule.status !== 'pending_12h' && deletionSchedule.status !== 'executed')
    ) {
      return;
    }
    const effectiveMs = new Date(deletionSchedule.effectiveAt).getTime();
    if (!Number.isFinite(effectiveMs) && deletionSchedule.status !== 'executed') return;

    const executeFinalDeletion = () => {
      const guardKey = `${cloudUser.uid}:${deletionSchedule.effectiveAt}`;
      if (deletionExecutionRef.current === guardKey) return;
      deletionExecutionRef.current = guardKey;

      finalizeExpiredCloudDeletion(cloudUser)
        .then(result => {
          if (result === 'requires_reauth') {
            showToast('Finestra di 12 ore conclusa: conferma l’identità per completare l’eliminazione.');
            setIsLocked(true);
          } else {
            showToast('Big Account eliminato definitivamente anche dal database.');
          }
        })
        .catch(() => {
          deletionExecutionRef.current = null;
        });
    };

    const remainingMs =
      deletionSchedule.status === 'executed' ? 0 : effectiveMs - Date.now();
    if (remainingMs <= 0) {
      executeFinalDeletion();
      return;
    }

    const timer = window.setTimeout(executeFinalDeletion, Math.min(remainingMs, 2147483647));
    return () => window.clearTimeout(timer);
  }, [cloudUser, deletionSchedule]);

  const handleSignOutDevice = async () => {
    try {
      await signOut(auth);
      showToast('Disconnesso da questo dispositivo');
    } catch {
      showToast('Errore durante la disconnessione.');
    }
  };

  const handleSaveProfile = async (
    updated: Partial<UserProfile>,
    confirmPasswordForEmailChange?: string
  ) => {
    if (!cloudUser) {
      throw new Error('Devi accedere al tuo Big Account per salvare le modifiche.');
    }
    const res = await saveCloudProfile(
      cloudUser.uid,
      updated,
      user,
      confirmPasswordForEmailChange
    );
    if (res.emailChangeRequested) {
      showToast(`Link di verifica inviato a ${res.emailChangeRequested}.`);
    } else {
      showToast('Profilo salvato e cifrato nel database');
    }
  };

  const handleUpdateEmailFromSheet = async (newEmail: string, password: string) => {
    if (!cloudUser) {
      throw new Error('Devi accedere al tuo Big Account.');
    }
    const res = await saveCloudProfile(cloudUser.uid, { email: newEmail }, user, password);
    showToast(
      res.emailChangeRequested
        ? `Link di verifica inviato a ${maskEmail(res.emailChangeRequested)}.`
        : 'Email di recupero cifrata aggiornata nel tuo vault.'
    );
  };

  const handleRevokeProduct = async (productId: string) => {
    if (!cloudUser) return;
    await updateCloudProductStatus(cloudUser.uid, productId, 'revoked');
    if (managedProduct && managedProduct.id === productId) {
      setManagedProduct(null);
    }
    showToast('Piattaforma disconnessa da tutti i dispositivi e rimossa dalla dashboard');
  };

  const handleRestoreProduct = async (productId: string) => {
    if (!cloudUser) return;
    await updateCloudProductStatus(cloudUser.uid, productId, 'authorized');
    if (managedProduct && managedProduct.id === productId) {
      setManagedProduct({ ...managedProduct, status: 'authorized' });
    }
    showToast('Accesso alla piattaforma riattivato');
  };

  const handleRenameDevice = async (deviceId: string, newName: string) => {
    if (!cloudUser) return;
    await renameCloudDevice(cloudUser.uid, deviceId, newName);
    showToast(`Dispositivo rinominato in «${newName}»`);
  };

  const handleToggleProductDeviceSession = async (
    productId: string,
    deviceId: string,
    disabled: boolean
  ) => {
    if (!cloudUser) return;
    const targetProduct = products.find(p => p.id === productId);
    const targetDevice = sessions.find(s => s.id === deviceId);
    await toggleCloudProductDeviceSession(
      cloudUser.uid,
      productId,
      deviceId,
      disabled,
      sessions.map(s => s.id)
    );
    const baseAuthorized = Array.isArray(targetProduct?.authorizedDeviceIds)
      ? targetProduct.authorizedDeviceIds
      : sessions
          .filter(s => !(targetProduct?.revokedDeviceIds ?? []).includes(s.id))
          .map(s => s.id);
    const nextAuthorized = disabled
      ? baseAuthorized.filter(id => id !== deviceId)
      : Array.from(new Set([...baseAuthorized, deviceId]));
    const nextRevoked = disabled
      ? Array.from(new Set([...(targetProduct?.revokedDeviceIds ?? []), deviceId]))
      : (targetProduct?.revokedDeviceIds ?? []).filter(id => id !== deviceId);
    const remainsConnected = targetProduct
      ? isProductConnectedOnAnyDevice(
          {
            ...targetProduct,
            authorizedDeviceIds: nextAuthorized,
            revokedDeviceIds: nextRevoked,
            status: nextAuthorized.length === 0 ? 'revoked' : 'authorized',
            globalStatus: nextAuthorized.length === 0 ? 'revoked' : 'authorized',
          },
          sessions
        )
      : nextAuthorized.length > 0;

    if (!remainsConnected) {
      setManagedProduct(null);
      showToast(
        `${targetProduct?.name || 'La piattaforma'} disconnesso da tutti i dispositivi e rimosso dalla dashboard`
      );
      return;
    }

    showToast(
      disabled
        ? `Sessione su ${targetDevice?.deviceName || 'dispositivo'} disabilitata per ${targetProduct?.name || 'la piattaforma'}`
        : `Sessione su ${targetDevice?.deviceName || 'dispositivo'} riattivata per ${targetProduct?.name || 'la piattaforma'}`
    );
  };

  const handleConfirmRevokeSession = async () => {
    if (!cloudUser || !revokingSession) return;
    await revokeCloudDevice(cloudUser.uid, revokingSession.id);
    showToast(`Sessione su ${revokingSession.deviceName} disconnessa`);
    setRevokingSession(null);
  };

  const handleConfirmDisconnectAll = async () => {
    if (!cloudUser) return;
    await disconnectOtherCloudDevices(cloudUser.uid, sessions);
    showToast('Disconnesso da tutti gli altri dispositivi');
    setIsDisconnectAllOpen(false);
  };

  const handleScheduleDeletion = async () => {
    if (!cloudUser) return;
    await scheduleCloudDeletion(cloudUser.uid);
    showToast('Eliminazione programmata: hai 12 ore di tempo per cambiare idea.');
  };

  const handleRemoveDeviceOnly = async () => {
    if (!cloudUser) return;
    await removeAccountFromThisDeviceOnly(cloudUser.uid);
    showToast('Account e autorizzazioni rimossi da questo dispositivo.');
  };

  const handleCancelDeletion = async () => {
    if (!cloudUser) return;
    await cancelCloudDeletion(cloudUser.uid);
    showToast('Eliminazione annullata. Il tuo Big Account è al sicuro.');
  };

  const handleRefreshSecurity = () => {
    // Le sottoscrizioni in tempo reale aggiornano passkey e domande automaticamente
  };

  const activeManagedProduct = managedProduct
    ? products.find(
        p => p.id === managedProduct.id && isProductConnectedOnAnyDevice(p, sessions)
      ) ?? null
    : null;

  const activeMorph: ActiveTileMorph = isEditProfileOpen
    ? 'morph-profile'
    : isSecuritySheetOpen
    ? 'morph-security'
    : activeManagedProduct
    ? `morph-product-${activeManagedProduct.id}`
    : isEmailSheetOpen
    ? 'morph-email'
    : isDevicesSheetOpen
    ? 'morph-devices'
    : isRecoveryQuestionsOpen
    ? 'morph-recovery'
    : isProductDataSheetOpen
    ? 'morph-data'
    : isDeleteModalOpen
    ? 'morph-delete'
    : null;

  const exitAuthorizeMode = () => {
    setAuthorizeRequest(null);
    if (typeof window !== 'undefined' && window.location.search.includes('big_auth')) {
      window.history.replaceState(null, '', window.location.pathname);
    }
  };

  const exitLogoutMode = () => {
    setLogoutRequest(null);
    if (typeof window !== 'undefined' && window.location.search.includes('big_auth')) {
      window.history.replaceState(null, '', window.location.pathname);
    }
  };

  const exitAdminRoute = () => {
    setIsAdminRoute(false);
    if (typeof window !== 'undefined') {
      const url = new URL(window.location.href);
      url.searchParams.delete('admin');
      if (url.hash.startsWith('#/admin')) {
        url.hash = '';
      }
      window.history.replaceState(null, '', url.pathname + url.search + url.hash);
    }
  };

  const handleResendVerification = async (password: string) => {
    await resendBigEmailVerificationWithPassword(password);
    showToast('Email di verifica inviata! Controlla la tua casella.');
  };

  const handleRefreshVerification = async () => {
    if (!cloudUser) return;
    const verified = await refreshBigEmailVerification(cloudUser.uid);
    if (verified) {
      showToast('Email di recupero verificata con successo!');
    } else {
      showToast('Verifica non ancora completata: clicca il link nella mail.');
    }
  };

  const vaultNeedsUnlock = Boolean(
    cloudUser && user.vaultState === 'needs_password_or_recovery'
  );

  const deletionExpiredPendingReauth = Boolean(
    deletionSchedule &&
      (deletionSchedule.status === 'executed' ||
        new Date(deletionSchedule.effectiveAt).getTime() <= Date.now())
  );

  const needsMandatorySecuritySetup = Boolean(
    cloudUser &&
      authReady &&
      passkeysLoaded &&
      questionsLoaded &&
      !isLocked &&
      !isPasswordRecoveryFlowActive &&
      !vaultNeedsUnlock &&
      !deletionExpiredPendingReauth &&
      passkeys.length === 0 &&
      questions.length === 0
  );

  return (
    <MotionConfig reducedMotion="user">
      {logoutRequest ? (
        <>
          <BigLogoutScreen
            request={logoutRequest}
            uid={cloudUser?.uid}
            isCloudAuthenticated={Boolean(cloudUser && authReady)}
            isCheckingAuth={!authReady}
            onOpenAuth={openAuthModal}
            onExitLogoutMode={exitLogoutMode}
          />

          <BigAuthModal
            isOpen={isAuthModalOpen}
            initialMode={authModalMode}
            onClose={() => setIsAuthModalOpen(false)}
            onSuccess={msg => showToast(msg)}
            onRecoveryFlowChange={setIsPasswordRecoveryFlowActive}
          />
        </>
      ) : authorizeRequest ? (
        <>
          <BigAuthorizeScreen
            request={authorizeRequest}
            user={user}
            uid={cloudUser?.uid}
            isCloudAuthenticated={Boolean(cloudUser && authReady)}
            isCheckingAuth={!authReady}
            onOpenAuth={openAuthModal}
            onExitAuthorizeMode={exitAuthorizeMode}
            onSwitchAccount={() => openAuthModal('login')}
          />

          <BigAuthModal
            isOpen={isAuthModalOpen}
            initialMode={authModalMode}
            onClose={() => setIsAuthModalOpen(false)}
            onSuccess={msg => showToast(msg)}
            onRecoveryFlowChange={setIsPasswordRecoveryFlowActive}
          />

          <MandatorySecurityModal
            isOpen={needsMandatorySecuritySetup}
            uid={cloudUser?.uid}
            userEmail={user.email}
            userDisplayName={`${user.firstName} ${user.lastName}`}
            onSuccess={msg => showToast(msg)}
            onSignOut={handleSignOutDevice}
          />
        </>
      ) : isAdminRoute ? (
        <>
          <AdminConnectDashboard
            isCloudAuthenticated={Boolean(cloudUser && authReady)}
            onOpenAuth={openAuthModal}
            onExit={exitAdminRoute}
            onTestAuthorizeFlow={app => {
              setIsAdminRoute(false);
              setAuthorizeRequest({
                clientId: app.clientId,
                redirectUri: app.redirectUri,
                scopes: app.allowedScopes,
                state: `test_${Date.now()}`,
                displayMode: 'redirect',
              });
            }}
            onShowFeedback={showToast}
          />
          <BigAuthModal
            isOpen={isAuthModalOpen}
            initialMode={authModalMode}
            onClose={() => setIsAuthModalOpen(false)}
            onSuccess={msg => showToast(msg)}
            onRecoveryFlowChange={setIsPasswordRecoveryFlowActive}
          />
          {toastMessage && (
            <div className="fixed bottom-6 left-1/2 -translate-x-1/2 sm:left-auto sm:right-6 sm:translate-x-0 z-50 big-modal-glass px-4 py-2.5 rounded-xl text-xs font-medium whitespace-nowrap">
              {toastMessage}
            </div>
          )}
        </>
      ) : !authReady ? (
        <div className="min-h-screen big-canvas flex flex-col items-center justify-center px-4 text-center">
          <div className="inline-flex items-center gap-2.5 bg-[#E3EEFF] rounded-full px-6 py-3 shadow-[0_14px_34px_rgba(0,48,130,0.16)] border border-[#0066FF]/20 dark:border-white/75 select-none">
            <BigHorizontalWordmark className="h-9 w-auto" />
            <span className="text-[26px] font-medium tracking-[-0.025em] text-[#062B63] leading-none pb-0.5 whitespace-nowrap">
              account
            </span>
          </div>
          <div className="mt-5 w-7 h-7 rounded-full border-[2.5px] border-[#0066FF]/20 border-t-[#0066FF] animate-spin" />
          <p className="mt-3 text-sm font-medium text-slate-700 dark:text-[#DCE4F2]">
            Sto verificando il tuo account Big...
          </p>
        </div>
      ) : !cloudUser || isPasswordRecoveryFlowActive ? (
        <>
          <BigUnauthenticatedWelcome
            themePreference={themePreference}
            onChangeTheme={setThemePreference}
            onSecretAdminTrigger={() => setIsAdminRoute(true)}
            onSuccess={msg => showToast(msg)}
            onRecoveryFlowChange={setIsPasswordRecoveryFlowActive}
          />
          {toastMessage && (
            <div className="fixed bottom-6 left-1/2 -translate-x-1/2 sm:left-auto sm:right-6 sm:translate-x-0 z-50 big-modal-glass px-4 py-2.5 rounded-xl text-xs font-medium whitespace-nowrap">
              {toastMessage}
            </div>
          )}
        </>
      ) : (
        <div className="min-h-screen big-canvas flex flex-col">
          {/* Intestazione compatta con pillola Big account e menu 4 palline 2x2 con slider tema */}
          <Header
            user={user}
            isCloudAuthenticated={Boolean(cloudUser && authReady)}
            themePreference={themePreference}
            onChangeTheme={setThemePreference}
            onOpenAuth={openAuthModal}
            onSignOutDevice={handleSignOutDevice}
            onLockDashboard={() => setIsLocked(true)}
            onSecretAdminTrigger={() => setIsAdminRoute(true)}
          />

          {/* Mosaico Control Center adattivo per smartphone e desktop */}
          <main className="flex-1 w-full">
            {deletionSchedule && (
              <div className="max-w-md md:max-w-3xl lg:max-w-6xl mx-auto px-4 sm:px-6 pt-2 pb-3">
                <DeletionBanner
                  schedule={deletionSchedule}
                  onCancelDeletion={handleCancelDeletion}
                />
              </div>
            )}

            <ControlCenterDashboard
              user={user}
              products={products}
              sessions={sessions}
              passkeys={passkeys}
              questions={questions}
              isCloudAuthenticated={Boolean(cloudUser)}
              activeMorph={activeMorph}
              onOpenAuth={openAuthModal}
              onEditProfile={() => setIsEditProfileOpen(true)}
              onOpenSecurity={() => setIsSecuritySheetOpen(true)}
              onManageProduct={prod => setManagedProduct(prod)}
              onOpenEmail={() => setIsEmailSheetOpen(true)}
              onOpenDevices={() => setIsDevicesSheetOpen(true)}
              onOpenRecovery={() => setIsRecoveryQuestionsOpen(true)}
              onOpenProductData={() => setIsProductDataSheetOpen(true)}
              onOpenDelete={() => setIsDeleteModalOpen(true)}
            />
          </main>

          {/* Toast */}
          {toastMessage && (
            <div className="fixed bottom-6 left-1/2 -translate-x-1/2 sm:left-auto sm:right-6 sm:translate-x-0 z-50 big-modal-glass px-4 py-2.5 rounded-xl text-xs font-medium whitespace-nowrap">
              {toastMessage}
            </div>
          )}

          {/* Modale nativo Accedi / Crea Big Account / Recupera */}
          <BigAuthModal
            isOpen={isAuthModalOpen}
            initialMode={authModalMode}
            onClose={() => setIsAuthModalOpen(false)}
            onSuccess={msg => showToast(msg)}
            onRecoveryFlowChange={setIsPasswordRecoveryFlowActive}
          />

          {/* Popup con espansione morphing dalle tile ed effetto blur */}
          <SecurityOverviewModal
            isOpen={isSecuritySheetOpen}
            passkeys={passkeys}
            questionsCount={questions.length}
            onClose={() => setIsSecuritySheetOpen(false)}
            onOpenPassword={() => setIsChangePasswordOpen(true)}
            onOpenPasskeys={() => setIsManagePasskeysOpen(true)}
            onOpenRecovery={() => setIsRecoveryQuestionsOpen(true)}
          />

          <DevicesModal
            isOpen={isDevicesSheetOpen}
            sessions={sessions}
            onClose={() => setIsDevicesSheetOpen(false)}
            onRenameDevice={handleRenameDevice}
            onRevokeSession={sess => setRevokingSession(sess)}
            onDisconnectAll={() => setIsDisconnectAllOpen(true)}
          />

          <EmailVerifiedModal
            isOpen={isEmailSheetOpen}
            user={user}
            isCloudAuthenticated={Boolean(cloudUser)}
            onResendVerification={handleResendVerification}
            onUpdateEmail={handleUpdateEmailFromSheet}
            onRefreshVerification={handleRefreshVerification}
            onClose={() => setIsEmailSheetOpen(false)}
          />

          <ProductDataModal
            isOpen={isProductDataSheetOpen}
            products={products}
            sessions={sessions}
            onClose={() => setIsProductDataSheetOpen(false)}
            onSelectProduct={prod => setManagedProduct(prod)}
          />

          <EditProfileModal
            user={user}
            isOpen={isEditProfileOpen}
            isCloudAuthenticated={Boolean(cloudUser)}
            onClose={() => setIsEditProfileOpen(false)}
            onSave={handleSaveProfile}
          />

          <ManageProductModal
            product={activeManagedProduct}
            sessions={sessions}
            isOpen={Boolean(activeManagedProduct)}
            onClose={() => setManagedProduct(null)}
            onRevoke={handleRevokeProduct}
            onRestore={handleRestoreProduct}
            onRenameDevice={handleRenameDevice}
            onToggleDeviceSession={handleToggleProductDeviceSession}
          />

          <ChangePasswordModal
            isOpen={isChangePasswordOpen}
            isCloudAuthenticated={Boolean(cloudUser)}
            userEmail={user.email}
            onClose={() => setIsChangePasswordOpen(false)}
            onSuccess={() => showToast('Password modificata con successo')}
          />

          <ManagePasskeysModal
            passkeys={passkeys}
            recoveryQuestionsCount={questions.length}
            isOpen={isManagePasskeysOpen}
            isCloudAuthenticated={Boolean(cloudUser)}
            uid={cloudUser?.uid}
            userEmail={user.email}
            userDisplayName={`${user.firstName} ${user.lastName}`}
            onClose={() => setIsManagePasskeysOpen(false)}
            onRefresh={handleRefreshSecurity}
            onOpenRecovery={() => setIsRecoveryQuestionsOpen(true)}
          />

          <RecoveryQuestionsModal
            questions={questions}
            passkeysCount={passkeys.length}
            isOpen={isRecoveryQuestionsOpen}
            isCloudAuthenticated={Boolean(cloudUser)}
            uid={cloudUser?.uid}
            onClose={() => setIsRecoveryQuestionsOpen(false)}
            onRefresh={handleRefreshSecurity}
            onOpenPasskeys={() => setIsManagePasskeysOpen(true)}
          />

          <MandatorySecurityModal
            isOpen={needsMandatorySecuritySetup}
            uid={cloudUser?.uid}
            userEmail={user.email}
            userDisplayName={`${user.firstName} ${user.lastName}`}
            onSuccess={msg => showToast(msg)}
            onSignOut={handleSignOutDevice}
          />

          <RevokeSessionModal
            session={revokingSession}
            isOpen={Boolean(revokingSession)}
            onClose={() => setRevokingSession(null)}
            onConfirm={handleConfirmRevokeSession}
          />

          <RevokeSessionModal
            session={null}
            isAllSessions={true}
            isOpen={isDisconnectAllOpen}
            onClose={() => setIsDisconnectAllOpen(false)}
            onConfirm={handleConfirmDisconnectAll}
          />

          <DeleteAccountModal
            isOpen={isDeleteModalOpen}
            isCloudAuthenticated={Boolean(cloudUser)}
            uid={cloudUser?.uid}
            passkeys={passkeys}
            onClose={() => setIsDeleteModalOpen(false)}
            onRemoveDeviceOnly={handleRemoveDeviceOnly}
            onScheduled={handleScheduleDeletion}
          />

          <ReauthModal
            user={user}
            passkeys={passkeys}
            questions={questions}
            isCloudAuthenticated={Boolean(cloudUser)}
            uid={cloudUser?.uid}
            isOpen={isLocked || vaultNeedsUnlock}
            requiresPasswordOnly={deletionExpiredPendingReauth}
            vaultNeedsUnlock={vaultNeedsUnlock}
            onVaultUnlocked={unlocked => {
              setUser(unlocked);
            }}
            onSuccess={() => {
              setIsLocked(false);
              if (deletionExpiredPendingReauth && cloudUser) {
                finalizeExpiredCloudDeletion(cloudUser)
                  .then(() => showToast('Big Account eliminato definitivamente anche dal database.'))
                  .catch(() => undefined);
                return;
              }
              showToast(
                vaultNeedsUnlock
                  ? 'Profilo cifrato decifrato con successo!'
                  : `Bentornato, ${user.firstName}!`
              );
            }}
            onSwitchAccountRequest={() => openAuthModal('login')}
          />
        </div>
      )}
    </MotionConfig>
  );
}

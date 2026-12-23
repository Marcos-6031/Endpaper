import { useCallback, useEffect, useRef, useState } from 'react';
import { onAuthStateChanged, User } from 'firebase/auth';
import {
  collection,
  deleteDoc,
  doc,
  getDoc,
  limit,
  onSnapshot,
  query,
  serverTimestamp,
  setDoc,
  Timestamp,
  updateDoc,
  where,
  writeBatch,
} from 'firebase/firestore';
import {
  auth,
  completeGoogleRedirectSignIn,
  db,
  firebaseProjectId,
  handleFirestoreError,
  isFirebaseConfigured,
  OperationType,
  signInWithGoogle,
  signOutAccount,
} from '../firebase';
import {
  CitationStyle,
  generateSafeDocId,
  PaperDraft,
  PaperReference,
  ReferenceGroup,
  sanitizeGroupPayload,
  sanitizePaperDraft,
  SCHEMA_LIMITS,
  UserProfile,
} from '../types/library';
import { STARTER_GROUPS, STARTER_PAPERS } from '../data/samplePapers';
import { deletePdfBlob, listStoredPdfIds } from '../utils/pdfStorage';

const LOCAL_PAPERS_KEY = 'folionote_local_papers_v1';
const LOCAL_GROUPS_KEY = 'folionote_local_groups_v1';

function toMillis(val: unknown): number {
  if (val instanceof Timestamp) return val.toMillis();
  if (typeof val === 'number') return val;
  if (val && typeof val === 'object' && 'seconds' in val && typeof (val as { seconds: number }).seconds === 'number') {
    return (val as { seconds: number }).seconds * 1000;
  }
  return Date.now();
}

function buildInitialLocalData(): { groups: ReferenceGroup[]; papers: PaperReference[] } {
  const now = Date.now();
  const groupIdMap: Record<string, string> = {};
  const groups: ReferenceGroup[] = STARTER_GROUPS.map((g, idx) => {
    const id = g.key;
    groupIdMap[g.key] = id;
    return {
      id,
      ownerId: 'local_guest',
      name: g.name,
      description: g.description,
      sortOrder: idx,
      createdAtMs: now - (STARTER_GROUPS.length - idx) * 60000,
      updatedAtMs: now - (STARTER_GROUPS.length - idx) * 60000,
    };
  });

  const papers: PaperReference[] = STARTER_PAPERS.map((s, idx) => {
    const sanitized = sanitizePaperDraft({
      ...s.draft,
      groupIds: s.groupKeys.map((k) => groupIdMap[k]).filter(Boolean),
    });
    return {
      id: `local_paper_${idx + 1}`,
      ownerId: 'local_guest',
      ...sanitized,
      createdAtMs: now - (STARTER_PAPERS.length - idx) * 3600000,
      updatedAtMs: now - (STARTER_PAPERS.length - idx) * 3600000,
    };
  });

  return { groups, papers };
}

function loadLocalLibrary(): { groups: ReferenceGroup[]; papers: PaperReference[] } {
  try {
    const rawGroups = localStorage.getItem(LOCAL_GROUPS_KEY);
    const rawPapers = localStorage.getItem(LOCAL_PAPERS_KEY);
    if (rawGroups && rawPapers) {
      return {
        groups: JSON.parse(rawGroups) as ReferenceGroup[],
        papers: JSON.parse(rawPapers) as PaperReference[],
      };
    }
  } catch {
    // Fall back to initial curated sample data
  }
  const initial = buildInitialLocalData();
  try {
    localStorage.setItem(LOCAL_GROUPS_KEY, JSON.stringify(initial.groups));
    localStorage.setItem(LOCAL_PAPERS_KEY, JSON.stringify(initial.papers));
  } catch {
    // Ignore storage quota errors
  }
  return initial;
}

export function useLibraryData() {
  const [user, setUser] = useState<User | null>(null);
  const [authReady, setAuthReady] = useState(false);
  const [profile, setProfile] = useState<UserProfile | null>(null);
  const [papers, setPapers] = useState<PaperReference[]>([]);
  const [groups, setGroups] = useState<ReferenceGroup[]>([]);
  const [loading, setLoading] = useState(true);
  const [syncError, setSyncError] = useState<string | null>(null);
  const [storedPdfIds, setStoredPdfIds] = useState<Set<string>>(new Set());
  const [authBusy, setAuthBusy] = useState(false);

  const profileEnsuredUidRef = useRef<string | null>(null);

  const refreshStoredPdfIds = useCallback(async () => {
    const ids = await listStoredPdfIds();
    setStoredPdfIds(ids);
  }, []);

  useEffect(() => {
    void refreshStoredPdfIds();
  }, [refreshStoredPdfIds]);

  // Listen to Firebase Auth state & resolve any pending redirect sign-in (Safari fallback)
  useEffect(() => {
    if (!auth) {
      setAuthReady(true);
      return;
    }
    completeGoogleRedirectSignIn().catch((err: unknown) => {
      const code = (err as { code?: string })?.code;
      if (code === 'auth/unauthorized-domain') {
        const host = typeof window !== 'undefined' ? window.location.hostname : '';
        setSyncError(
          `此網域（${host}）尚未加入 Firebase 授權網域。請至 Firebase Console（專案 ${firebaseProjectId}）→ Authentication → Settings → Authorized domains 新增「${host}」後即可登入。`,
        );
      }
    });
    const unsub = onAuthStateChanged(auth, (u) => {
      setUser(u);
      setAuthReady(true);
      if (!u) {
        profileEnsuredUidRef.current = null;
        setProfile(null);
      }
    });
    return unsub;
  }, []);

  // Ensure /users/{uid} exists before querying subcollections (Master Gate invariant)
  const ensureUserProfile = useCallback(async (u: User): Promise<UserProfile> => {
    if (!db) {
      throw new Error('Firebase Firestore 尚未初始化');
    }
    const userPath = `users/${u.uid}`;
    const userRef = doc(db, 'users', u.uid);
    try {
      const snap = await getDoc(userRef);
      if (snap.exists()) {
        const d = snap.data();
        const loaded: UserProfile = {
          uid: u.uid,
          displayName: String(d.displayName || u.displayName || ''),
          email: String(d.email || u.email || ''),
          photoURL: String(d.photoURL || u.photoURL || ''),
          defaultCitationStyle: (d.defaultCitationStyle as CitationStyle) || 'apa7',
          seededDemo: Boolean(d.seededDemo),
        };
        return loaded;
      }
      const newProfile: UserProfile = {
        uid: u.uid,
        displayName: (u.displayName || '研究學者').slice(0, SCHEMA_LIMITS.DISPLAY_NAME_MAX),
        email: (u.email || '').slice(0, SCHEMA_LIMITS.EMAIL_MAX),
        photoURL: (u.photoURL || '').slice(0, SCHEMA_LIMITS.PHOTO_URL_MAX),
        defaultCitationStyle: 'apa7',
        seededDemo: false,
      };
      await setDoc(userRef, {
        ...newProfile,
        createdAt: serverTimestamp(),
        updatedAt: serverTimestamp(),
      });
      return newProfile;
    } catch (err) {
      handleFirestoreError(err, OperationType.WRITE, userPath);
    }
  }, []);

  // Subscribe to Firestore when signed in, or load local workspace when signed out
  useEffect(() => {
    if (!authReady) return;

    if (!user || !db) {
      const local = loadLocalLibrary();
      setGroups(local.groups);
      setPapers(local.papers);
      setLoading(false);
      setSyncError(null);
      return;
    }

    const activeDb = db;
    let cancelled = false;
    let unsubGroups: (() => void) | null = null;
    let unsubPapers: (() => void) | null = null;

    setLoading(true);
    setSyncError(null);

    const startCloudSync = async () => {
      try {
        if (profileEnsuredUidRef.current !== user.uid) {
          const prof = await ensureUserProfile(user);
          if (cancelled) return;
          profileEnsuredUidRef.current = user.uid;
          setProfile(prof);
        }

        const groupsPath = `users/${user.uid}/groups`;
        const papersPath = `users/${user.uid}/papers`;

        const groupsQ = query(
          collection(activeDb, groupsPath),
          where('ownerId', '==', user.uid),
          limit(100),
        );

        const papersQ = query(
          collection(activeDb, papersPath),
          where('ownerId', '==', user.uid),
          limit(250),
        );

        let gotGroups = false;
        let gotPapers = false;
        const finishLoadingIfReady = () => {
          if (gotGroups && gotPapers && !cancelled) {
            setLoading(false);
          }
        };

        unsubGroups = onSnapshot(
          groupsQ,
          (snap) => {
            if (cancelled) return;
            const list: ReferenceGroup[] = snap.docs
              .map((d) => {
                const data = d.data();
                return {
                  id: d.id,
                  ownerId: String(data.ownerId || user.uid),
                  name: String(data.name || ''),
                  description: String(data.description || ''),
                  sortOrder: typeof data.sortOrder === 'number' ? data.sortOrder : 0,
                  createdAtMs: toMillis(data.createdAt),
                  updatedAtMs: toMillis(data.updatedAt),
                };
              })
              .sort((a, b) => a.sortOrder - b.sortOrder || a.name.localeCompare(b.name));
            setGroups(list);
            gotGroups = true;
            finishLoadingIfReady();
          },
          (err) => {
            setSyncError('無法讀取雲端群組資料，請確認帳號權限或網路連線。');
            setLoading(false);
            handleFirestoreError(err, OperationType.LIST, groupsPath);
          },
        );

        unsubPapers = onSnapshot(
          papersQ,
          (snap) => {
            if (cancelled) return;
            const list: PaperReference[] = snap.docs
              .map((d) => {
                const data = d.data();
                const sanitized = sanitizePaperDraft(data as Partial<PaperDraft>);
                return {
                  id: d.id,
                  ownerId: String(data.ownerId || user.uid),
                  ...sanitized,
                  createdAtMs: toMillis(data.createdAt),
                  updatedAtMs: toMillis(data.updatedAt),
                };
              })
              .sort((a, b) => b.createdAtMs - a.createdAtMs);
            setPapers(list);
            gotPapers = true;
            finishLoadingIfReady();
          },
          (err) => {
            setSyncError('無法讀取雲端論文書庫，請確認帳號權限或網路連線。');
            setLoading(false);
            handleFirestoreError(err, OperationType.LIST, papersPath);
          },
        );
      } catch (err) {
        if (!cancelled) {
          setSyncError(err instanceof Error ? err.message : '雲端書庫初始化失敗');
          setLoading(false);
        }
      }
    };

    void startCloudSync();

    return () => {
      cancelled = true;
      unsubGroups?.();
      unsubPapers?.();
    };
  }, [authReady, user, ensureUserProfile]);

  const persistLocal = useCallback((nextGroups: ReferenceGroup[], nextPapers: PaperReference[]) => {
    try {
      localStorage.setItem(LOCAL_GROUPS_KEY, JSON.stringify(nextGroups));
      localStorage.setItem(LOCAL_PAPERS_KEY, JSON.stringify(nextPapers));
    } catch {
      // Ignore storage quota errors
    }
  }, []);

  const addPaper = useCallback(
    async (draftInput: Partial<PaperDraft>, preferredId?: string): Promise<PaperReference> => {
      const sanitized = sanitizePaperDraft(draftInput);
      const id = preferredId && SCHEMA_LIMITS.ID_PATTERN.test(preferredId) ? preferredId : generateSafeDocId('ref');
      const now = Date.now();

      if (!user || !db) {
        const created: PaperReference = {
          id,
          ownerId: 'local_guest',
          ...sanitized,
          createdAtMs: now,
          updatedAtMs: now,
        };
        setPapers((prev) => {
          const next = [created, ...prev];
          persistLocal(groups, next);
          return next;
        });
        return created;
      }

      const paperPath = `users/${user.uid}/papers/${id}`;
      try {
        await setDoc(doc(db, 'users', user.uid, 'papers', id), {
          ownerId: user.uid,
          ...sanitized,
          createdAt: serverTimestamp(),
          updatedAt: serverTimestamp(),
        });
        return {
          id,
          ownerId: user.uid,
          ...sanitized,
          createdAtMs: now,
          updatedAtMs: now,
        };
      } catch (err) {
        handleFirestoreError(err, OperationType.CREATE, paperPath);
      }
    },
    [user, groups, persistLocal],
  );

  const addPapersBatch = useCallback(
    async (drafts: Partial<PaperDraft>[]): Promise<PaperReference[]> => {
      if (drafts.length === 0) return [];
      const now = Date.now();

      if (!user || !db) {
        const createdList: PaperReference[] = drafts.map((d, idx) => ({
          id: generateSafeDocId(`ref${idx}`),
          ownerId: 'local_guest',
          ...sanitizePaperDraft(d),
          createdAtMs: now - idx,
          updatedAtMs: now - idx,
        }));
        setPapers((prev) => {
          const next = [...createdList, ...prev];
          persistLocal(groups, next);
          return next;
        });
        return createdList;
      }

      const papersPath = `users/${user.uid}/papers`;
      try {
        const batch = writeBatch(db);
        const createdList: PaperReference[] = [];
        for (let idx = 0; idx < drafts.length; idx++) {
          const sanitized = sanitizePaperDraft(drafts[idx]);
          const id = generateSafeDocId(`ref${idx}`);
          const ref = doc(db, 'users', user.uid, 'papers', id);
          batch.set(ref, {
            ownerId: user.uid,
            ...sanitized,
            createdAt: serverTimestamp(),
            updatedAt: serverTimestamp(),
          });
          createdList.push({
            id,
            ownerId: user.uid,
            ...sanitized,
            createdAtMs: now - idx,
            updatedAtMs: now - idx,
          });
        }
        await batch.commit();
        return createdList;
      } catch (err) {
        handleFirestoreError(err, OperationType.WRITE, papersPath);
      }
    },
    [user, groups, persistLocal],
  );

  const updatePaper = useCallback(
    async (paperId: string, patch: Partial<PaperDraft>): Promise<void> => {
      const existing = papers.find((p) => p.id === paperId);
      if (!existing) return;

      const merged = sanitizePaperDraft({ ...existing, ...patch });

      if (!user || !db) {
        setPapers((prev) => {
          const next = prev.map((p) =>
            p.id === paperId ? { ...p, ...merged, updatedAtMs: Date.now() } : p,
          );
          persistLocal(groups, next);
          return next;
        });
        return;
      }

      const paperPath = `users/${user.uid}/papers/${paperId}`;
      try {
        // Send only explicit mutable fields matching our security rule actions
        const updatePayload: Record<string, unknown> = {
          updatedAt: serverTimestamp(),
        };
        const patchKeys = Object.keys(patch) as (keyof PaperDraft)[];
        for (const key of patchKeys) {
          if (key in merged) {
            updatePayload[key] = merged[key];
          }
        }
        await updateDoc(doc(db, 'users', user.uid, 'papers', paperId), updatePayload);
      } catch (err) {
        handleFirestoreError(err, OperationType.UPDATE, paperPath);
      }
    },
    [user, papers, groups, persistLocal],
  );

  const deletePaperPermanently = useCallback(
    async (paperId: string): Promise<void> => {
      await deletePdfBlob(paperId);
      void refreshStoredPdfIds();

      if (!user || !db) {
        setPapers((prev) => {
          const next = prev.filter((p) => p.id !== paperId);
          persistLocal(groups, next);
          return next;
        });
        return;
      }

      const paperPath = `users/${user.uid}/papers/${paperId}`;
      try {
        await deleteDoc(doc(db, 'users', user.uid, 'papers', paperId));
      } catch (err) {
        handleFirestoreError(err, OperationType.DELETE, paperPath);
      }
    },
    [user, groups, persistLocal, refreshStoredPdfIds],
  );

  const createGroup = useCallback(
    async (name: string, description = ''): Promise<ReferenceGroup> => {
      const sanitized = sanitizeGroupPayload(name, description, groups.length);
      const id = generateSafeDocId('grp');
      const now = Date.now();

      if (!user || !db) {
        const created: ReferenceGroup = {
          id,
          ownerId: 'local_guest',
          ...sanitized,
          createdAtMs: now,
          updatedAtMs: now,
        };
        setGroups((prev) => {
          const next = [...prev, created];
          persistLocal(next, papers);
          return next;
        });
        return created;
      }

      const groupPath = `users/${user.uid}/groups/${id}`;
      try {
        await setDoc(doc(db, 'users', user.uid, 'groups', id), {
          ownerId: user.uid,
          ...sanitized,
          createdAt: serverTimestamp(),
          updatedAt: serverTimestamp(),
        });
        return {
          id,
          ownerId: user.uid,
          ...sanitized,
          createdAtMs: now,
          updatedAtMs: now,
        };
      } catch (err) {
        handleFirestoreError(err, OperationType.CREATE, groupPath);
      }
    },
    [user, groups.length, papers, persistLocal],
  );

  const renameGroup = useCallback(
    async (groupId: string, name: string, description = ''): Promise<void> => {
      const existing = groups.find((g) => g.id === groupId);
      if (!existing) return;
      const sanitized = sanitizeGroupPayload(name, description, existing.sortOrder);

      if (!user || !db) {
        setGroups((prev) => {
          const next = prev.map((g) =>
            g.id === groupId ? { ...g, ...sanitized, updatedAtMs: Date.now() } : g,
          );
          persistLocal(next, papers);
          return next;
        });
        return;
      }

      const groupPath = `users/${user.uid}/groups/${groupId}`;
      try {
        await updateDoc(doc(db, 'users', user.uid, 'groups', groupId), {
          name: sanitized.name,
          description: sanitized.description,
          sortOrder: sanitized.sortOrder,
          updatedAt: serverTimestamp(),
        });
      } catch (err) {
        handleFirestoreError(err, OperationType.UPDATE, groupPath);
      }
    },
    [user, groups, papers, persistLocal],
  );

  const deleteGroup = useCallback(
    async (groupId: string): Promise<void> => {
      if (!user || !db) {
        const nextGroups = groups.filter((g) => g.id !== groupId);
        const nextPapers = papers.map((p) =>
          p.groupIds.includes(groupId)
            ? { ...p, groupIds: p.groupIds.filter((id) => id !== groupId) }
            : p,
        );
        setGroups(nextGroups);
        setPapers(nextPapers);
        persistLocal(nextGroups, nextPapers);
        return;
      }

      const groupPath = `users/${user.uid}/groups/${groupId}`;
      try {
        const activeDb = db;
        const batch = writeBatch(activeDb);
        batch.delete(doc(activeDb, 'users', user.uid, 'groups', groupId));
        papers
          .filter((p) => p.groupIds.includes(groupId))
          .forEach((p) => {
            batch.update(doc(activeDb, 'users', user.uid, 'papers', p.id), {
              groupIds: p.groupIds.filter((id) => id !== groupId),
              updatedAt: serverTimestamp(),
            });
          });
        await batch.commit();
      } catch (err) {
        handleFirestoreError(err, OperationType.DELETE, groupPath);
      }
    },
    [user, groups, papers, persistLocal],
  );

  const seedStarterLibraryInCloud = useCallback(async () => {
    if (!user || !db) return;
    const activeDb = db;
    const basePath = `users/${user.uid}`;
    try {
      const batch = writeBatch(activeDb);
      const groupIdMap: Record<string, string> = {};
      STARTER_GROUPS.forEach((g, idx) => {
        const id = generateSafeDocId(`grp${idx}`);
        groupIdMap[g.key] = id;
        const sanitized = sanitizeGroupPayload(g.name, g.description, idx);
        batch.set(doc(activeDb, 'users', user.uid, 'groups', id), {
          ownerId: user.uid,
          ...sanitized,
          createdAt: serverTimestamp(),
          updatedAt: serverTimestamp(),
        });
      });

      STARTER_PAPERS.forEach((s, idx) => {
        const id = generateSafeDocId(`ref${idx}`);
        const sanitized = sanitizePaperDraft({
          ...s.draft,
          groupIds: s.groupKeys.map((k) => groupIdMap[k]).filter(Boolean),
        });
        batch.set(doc(activeDb, 'users', user.uid, 'papers', id), {
          ownerId: user.uid,
          ...sanitized,
          createdAt: serverTimestamp(),
          updatedAt: serverTimestamp(),
        });
      });

      batch.update(doc(activeDb, 'users', user.uid), {
        seededDemo: true,
        updatedAt: serverTimestamp(),
      });
      await batch.commit();
      setProfile((prev) => (prev ? { ...prev, seededDemo: true } : prev));
    } catch (err) {
      handleFirestoreError(err, OperationType.WRITE, basePath);
    }
  }, [user]);

  const updateCitationPreference = useCallback(
    async (style: CitationStyle) => {
      if (!user || !db) return;
      const userPath = `users/${user.uid}`;
      try {
        await updateDoc(doc(db, 'users', user.uid), {
          defaultCitationStyle: style,
          updatedAt: serverTimestamp(),
        });
        setProfile((prev) => (prev ? { ...prev, defaultCitationStyle: style } : prev));
      } catch (err) {
        handleFirestoreError(err, OperationType.UPDATE, userPath);
      }
    },
    [user],
  );

  const handleSignIn = useCallback(async () => {
    setAuthBusy(true);
    setSyncError(null);
    try {
      await signInWithGoogle();
    } catch (err: unknown) {
      const code = (err as { code?: string })?.code;
      if (code === 'auth/popup-closed-by-user' || code === 'auth/cancelled-popup-request') {
        return;
      }
      if (code === 'auth/unauthorized-domain') {
        const host = typeof window !== 'undefined' ? window.location.hostname : '';
        setSyncError(
          `此網域（${host}）尚未加入 Firebase 授權網域。請至 Firebase Console（專案 ${firebaseProjectId}）→ Authentication → Settings → Authorized domains 新增「${host}」後再重新登入。`,
        );
      } else if (code === 'auth/network-request-failed') {
        setSyncError('網路連線異常，無法連接 Google 登入服務，請檢查網路或關閉廣告阻擋器後重試。');
      } else if (code === 'auth/operation-not-allowed') {
        setSyncError('Firebase 尚未啟用 Google 登入提供者，請於 Firebase Console → Authentication → Sign-in method 啟用 Google。');
      } else {
        setSyncError(
          `Google 登入失敗（${code || '未知錯誤'}），請稍後再試或檢查 Safari 彈出視窗與跨網站追蹤設定。`,
        );
      }
    } finally {
      setAuthBusy(false);
    }
  }, []);

  const handleSignOut = useCallback(async () => {
    setAuthBusy(true);
    try {
      await signOutAccount();
    } finally {
      setAuthBusy(false);
    }
  }, []);

  return {
    cloudAvailable: isFirebaseConfigured,
    user,
    authReady,
    authBusy,
    profile,
    papers,
    groups,
    loading,
    syncError,
    storedPdfIds,
    refreshStoredPdfIds,
    addPaper,
    addPapersBatch,
    updatePaper,
    deletePaperPermanently,
    createGroup,
    renameGroup,
    deleteGroup,
    seedStarterLibraryInCloud,
    updateCitationPreference,
    handleSignIn,
    handleSignOut,
  };
}

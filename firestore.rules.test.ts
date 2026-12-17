import { SCHEMA_LIMITS, ALLOWED_CITATION_STYLES, ALLOWED_READING_STATUSES, ALLOWED_REFERENCE_TYPES } from './src/types/library';

interface MockAuth {
  uid: string;
  email_verified: boolean;
}

interface SecurityTestCase {
  name: string;
  auth: MockAuth | null;
  targetUserId: string;
  docId: string;
  operation: 'get' | 'list' | 'create' | 'update' | 'delete';
  parentExists: boolean;
  payload?: Record<string, unknown>;
  existing?: Record<string, unknown>;
  expectedAllowed: boolean;
}

const VALID_TIMESTAMP = 'SERVER_TIME';

const VALID_PAPER_BASE: Record<string, unknown> = {
  ownerId: 'user_alice',
  title: 'Attention Is All You Need',
  authors: ['Ashish Vaswani'],
  year: 2017,
  journal: 'NeurIPS',
  volume: '30',
  issue: '',
  pages: '5998-6008',
  doi: '10.48550/arXiv.1706.03762',
  arxivId: '1706.03762',
  url: 'https://arxiv.org/abs/1706.03762',
  referenceType: 'conference',
  abstract: 'A sequence transduction model based solely on attention.',
  tags: ['Transformer'],
  groupIds: ['grp_1'],
  status: 'unread',
  starred: false,
  rating: 5,
  trashed: false,
  pdfFileName: '',
  pdfUrl: '',
  citeKey: 'vaswani2017attention',
  notes: {
    researchQuestion: '',
    methodology: '',
    keyFindings: '',
    personalNotes: '',
  },
  excerpts: [],
  createdAt: VALID_TIMESTAMP,
  updatedAt: VALID_TIMESTAMP,
};

const REQUIRED_PAPER_KEYS = Object.keys(VALID_PAPER_BASE);

function simulatePaperRule(tc: SecurityTestCase): boolean {
  if (!tc.auth || !tc.auth.email_verified) return false;
  if (tc.auth.uid !== tc.targetUserId) return false;
  if (!tc.parentExists) return false;

  if (tc.operation !== 'list') {
    if (!SCHEMA_LIMITS.ID_PATTERN.test(tc.docId) || tc.docId.length > SCHEMA_LIMITS.ID_MAX) {
      return false;
    }
  }

  if (tc.operation === 'list' || tc.operation === 'get' || tc.operation === 'delete') {
    return tc.existing?.ownerId === tc.auth.uid;
  }

  const data = tc.payload;
  if (!data) return false;

  const keys = Object.keys(data);
  const hasAll = REQUIRED_PAPER_KEYS.every((k) => keys.includes(k));
  const hasOnly = keys.every((k) => REQUIRED_PAPER_KEYS.includes(k));
  if (!hasAll || !hasOnly) return false;

  if (data.ownerId !== tc.auth.uid) return false;
  if (typeof data.title !== 'string' || data.title.length < 1 || data.title.length > SCHEMA_LIMITS.TITLE_MAX) return false;
  if (!Array.isArray(data.tags) || data.tags.length > SCHEMA_LIMITS.TAGS_MAX_ITEMS) return false;
  if (data.tags.length > 0 && typeof data.tags[0] !== 'string') return false;
  if (typeof data.rating !== 'number' || data.rating < 0 || data.rating > 5) return false;
  if (!ALLOWED_REFERENCE_TYPES.includes(data.referenceType as never)) return false;
  if (!ALLOWED_READING_STATUSES.includes(data.status as never)) return false;

  if (tc.operation === 'create') {
    return data.createdAt === VALID_TIMESTAMP && data.updatedAt === VALID_TIMESTAMP;
  }

  if (tc.operation === 'update') {
    if (!tc.existing) return false;
    if (data.ownerId !== tc.existing.ownerId) return false;
    if (data.createdAt !== tc.existing.createdAt) return false;
    if (data.updatedAt !== VALID_TIMESTAMP) return false;
    return true;
  }

  return false;
}

export const DIRTY_DOZEN_TESTS: SecurityTestCase[] = [
  {
    name: '1. Unverified email spoof rejected',
    auth: { uid: 'user_alice', email_verified: false },
    targetUserId: 'user_alice',
    docId: 'ref_1',
    operation: 'create',
    parentExists: true,
    payload: { ...VALID_PAPER_BASE },
    expectedAllowed: false,
  },
  {
    name: '2. Cross-tenant read rejected',
    auth: { uid: 'user_bob', email_verified: true },
    targetUserId: 'user_alice',
    docId: 'ref_1',
    operation: 'get',
    parentExists: true,
    existing: { ...VALID_PAPER_BASE },
    expectedAllowed: false,
  },
  {
    name: '3. Owner spoofing on create rejected',
    auth: { uid: 'user_alice', email_verified: true },
    targetUserId: 'user_alice',
    docId: 'ref_1',
    operation: 'create',
    parentExists: true,
    payload: { ...VALID_PAPER_BASE, ownerId: 'user_bob' },
    expectedAllowed: false,
  },
  {
    name: '4. Orphaned subcollection write without parent profile rejected',
    auth: { uid: 'user_alice', email_verified: true },
    targetUserId: 'user_alice',
    docId: 'ref_1',
    operation: 'create',
    parentExists: false,
    payload: { ...VALID_PAPER_BASE },
    expectedAllowed: false,
  },
  {
    name: '5. Shadow field injection rejected',
    auth: { uid: 'user_alice', email_verified: true },
    targetUserId: 'user_alice',
    docId: 'ref_1',
    operation: 'create',
    parentExists: true,
    payload: { ...VALID_PAPER_BASE, isAdmin: true },
    expectedAllowed: false,
  },
  {
    name: '6. Path ID poisoning rejected',
    auth: { uid: 'user_alice', email_verified: true },
    targetUserId: 'user_alice',
    docId: 'bad$id..hack',
    operation: 'create',
    parentExists: true,
    payload: { ...VALID_PAPER_BASE },
    expectedAllowed: false,
  },
  {
    name: '7. Backdated timestamp forgery rejected',
    auth: { uid: 'user_alice', email_verified: true },
    targetUserId: 'user_alice',
    docId: 'ref_1',
    operation: 'create',
    parentExists: true,
    payload: { ...VALID_PAPER_BASE, createdAt: '1999-01-01' },
    expectedAllowed: false,
  },
  {
    name: '8. Immutable createdAt tampering on update rejected',
    auth: { uid: 'user_alice', email_verified: true },
    targetUserId: 'user_alice',
    docId: 'ref_1',
    operation: 'update',
    parentExists: true,
    existing: { ...VALID_PAPER_BASE, createdAt: 'ORIGINAL_TIME' },
    payload: { ...VALID_PAPER_BASE, createdAt: 'FORGED_TIME' },
    expectedAllowed: false,
  },
  {
    name: '9. Value poisoning (rating out of bounds) rejected',
    auth: { uid: 'user_alice', email_verified: true },
    targetUserId: 'user_alice',
    docId: 'ref_1',
    operation: 'update',
    parentExists: true,
    existing: { ...VALID_PAPER_BASE },
    payload: { ...VALID_PAPER_BASE, rating: 99 },
    expectedAllowed: false,
  },
  {
    name: '10. Oversized title (600 chars) rejected',
    auth: { uid: 'user_alice', email_verified: true },
    targetUserId: 'user_alice',
    docId: 'ref_1',
    operation: 'create',
    parentExists: true,
    payload: { ...VALID_PAPER_BASE, title: 'A'.repeat(600) },
    expectedAllowed: false,
  },
  {
    name: '11. Array flood (>20 tags) rejected',
    auth: { uid: 'user_alice', email_verified: true },
    targetUserId: 'user_alice',
    docId: 'ref_1',
    operation: 'create',
    parentExists: true,
    payload: { ...VALID_PAPER_BASE, tags: Array.from({ length: 25 }, (_, i) => `tag_${i}`) },
    expectedAllowed: false,
  },
  {
    name: '12. Array type poisoning rejected',
    auth: { uid: 'user_alice', email_verified: true },
    targetUserId: 'user_alice',
    docId: 'ref_1',
    operation: 'create',
    parentExists: true,
    payload: { ...VALID_PAPER_BASE, tags: [12345] },
    expectedAllowed: false,
  },
  {
    name: 'Positive control: Valid owner create allowed',
    auth: { uid: 'user_alice', email_verified: true },
    targetUserId: 'user_alice',
    docId: 'ref_1',
    operation: 'create',
    parentExists: true,
    payload: { ...VALID_PAPER_BASE },
    expectedAllowed: true,
  },
];

export function runSecurityRuleAssertions(): void {
  if (!ALLOWED_CITATION_STYLES.includes('apa7')) {
    throw new Error('Citation style invariant failed');
  }
  for (const tc of DIRTY_DOZEN_TESTS) {
    const actual = simulatePaperRule(tc);
    if (actual !== tc.expectedAllowed) {
      throw new Error(`Security assertion failed for "${tc.name}": expected ${tc.expectedAllowed}, got ${actual}`);
    }
  }
}

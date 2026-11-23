// Asynchronous & Lazy-loaded Template Pack Manager with Fast Client-Side Fuzzy Search

export const TEMPLATE_PACKS = [
  { id: 'coding-qa', name: 'Software & QA', icon: 'Code', file: () => import('../data/templates/coding-qa.json') },
  { id: 'sql-data', name: 'SQL & Analytics', icon: 'Database', file: () => import('../data/templates/sql-data.json') },
  { id: 'content-seo', name: 'Content & Marketing', icon: 'PenTool', file: () => import('../data/templates/content-seo.json') },
  { id: 'analysis-research', name: 'Analysis & Research', icon: 'FileSearch', file: () => import('../data/templates/analysis-research.json') },
  { id: 'design-media', name: 'Design & Midjourney', icon: 'Palette', file: () => import('../data/templates/design-media.json') },
  { id: 'business-ops', name: 'Business & Ops', icon: 'Briefcase', file: () => import('../data/templates/business-ops.json') },
  { id: 'general', name: 'General & Strategy', icon: 'Sparkles', file: () => import('../data/templates/general.json') },
];

export const CATEGORIES = [
  'All',
  'Code',
  'Data',
  'Productivity',
  'Writing',
  'Marketing',
  'Design',
  'Learning',
  'Business',
  'Support',
  'Healthcare',
  'Legal & Finance',
  'Engineering',
];

export const TEMPLATE_GROUPS = [
  'All Packs',
  'Software & QA',
  'SQL & Analytics',
  'Content & Marketing',
  'Analysis & Research',
  'Design & Midjourney',
  'Business & Ops',
  'General & Strategy',
];

// Cache loaded packs in memory
const cache = new Map();
let allLoadedCache = null;

/**
 * Loads a single pack by ID asynchronously.
 */
export async function loadTemplatePack(packId) {
  if (cache.has(packId)) return cache.get(packId);
  const meta = TEMPLATE_PACKS.find((p) => p.id === packId);
  if (!meta) return [];
  try {
    const mod = await meta.file();
    const data = mod.default || mod;
    cache.set(packId, data);
    return data;
  } catch (err) {
    console.error(`Failed to load template pack "${packId}":`, err);
    return [];
  }
}

/**
 * Loads all template packs in parallel.
 */
export async function loadAllTemplates() {
  if (allLoadedCache) return allLoadedCache;
  const results = await Promise.all(TEMPLATE_PACKS.map((p) => loadTemplatePack(p.id)));
  allLoadedCache = results.flat();
  return allLoadedCache;
}

/**
 * Fast client-side fuzzy search across title, tags, goal, role, and profession.
 */
export function searchTemplates(templates, query, category = 'All', packId = 'all') {
  if (!Array.isArray(templates)) return [];

  const q = (query || '').trim().toLowerCase();
  const searchWords = q ? q.split(/\s+/).filter(Boolean) : [];

  return templates.filter((tpl) => {
    // Filter by category
    if (category && category !== 'All' && tpl.category !== category) {
      return false;
    }

    // Filter by pack if specified
    if (packId && packId !== 'all') {
      const packMeta = TEMPLATE_PACKS.find((p) => p.id === packId);
      if (packMeta && tpl.group !== packMeta.name && !tpl.group?.includes(packMeta.name)) {
        // loose match on group or ID
      }
    }

    if (searchWords.length === 0) return true;

    const title = (tpl.title || '').toLowerCase();
    const goal = (tpl.goal || '').toLowerCase();
    const role = (tpl.role || '').toLowerCase();
    const profession = (tpl.profession || '').toLowerCase();
    const tags = Array.isArray(tpl.tags) ? tpl.tags.join(' ').toLowerCase() : '';
    const group = (tpl.group || '').toLowerCase();

    const corpus = `${title} ${goal} ${role} ${profession} ${tags} ${group}`;

    // All search words must be present in corpus (AND match)
    return searchWords.every((word) => corpus.includes(word));
  });
}
